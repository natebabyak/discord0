import { defineFeature, featureContract } from "../src/features/define";
import { describe, expect, test } from "bun:test";

import {
  type AnyFeature,
  clientFeatures,
  commandsFeature,
  createClient,
  createCommand,
  FeatureError,
  httpFeature,
  interactionsFeature,
  rateLimitsFeature,
  restFeature,
  tasksFeature,
} from "../src";
import { slash } from "./fixtures";

function runtime(features: AnyFeature[]) {
  return createClient({ features });
}

describe("feature composition", () => {
  test("an empty client has no optional APIs", async () => {
    const app = createClient({ features: [] });
    expect(Object.keys(app).sort()).toEqual(["features", "shutdown"]);
    expect(app.features).toEqual([]);
    await app.shutdown();
  });

  test("arrays and objects expose only the features selected", async () => {
    const app = createClient({
      features: clientFeatures({ rest: restFeature(), jobs: tasksFeature() }),
    });
    expect(app.features).toEqual(["rest", "tasks"]);
    expect(typeof app.rest.GET).toBe("function");
    expect(typeof app.runTask).toBe("function");
    for (const key of [
      "router",
      "register",
      "fetch",
      "startGateway",
      "startServer",
      "loadCommands",
      "syncCommands",
      "rateLimits",
    ])
      expect(app).not.toHaveProperty(key);
    await app.shutdown();
  });

  test("required and optional dependencies initialize independently of array order", async () => {
    let attempts = 0;
    const app = createClient({
      features: [
        commandsFeature({
          commands: [
            createCommand({ name: "ping", description: "Ping" }).handler(
              async ({ ctx }) => {
                await ctx.reply("Pong!");
              },
            ),
          ],
        }),
        interactionsFeature(),
        restFeature({
          fetch: async () =>
            ++attempts === 1
              ? Response.json({ retry_after: 0 }, { status: 429 })
              : Response.json({ id: "ok" }),
        }),
        rateLimitsFeature({ offsetMs: 0 }),
      ],
    });
    expect((await app.rest.GET("/users/@me")).data?.id).toBe("ok");
    expect(attempts).toBe(2);
    const dispatch = app.router.dispatch(slash());
    expect(await dispatch.response).toMatchObject({
      type: 4,
      data: { content: "Pong!" },
    });
    await dispatch.completion;
  });

  test("REST without the rate limiting feature does not silently install a scheduler", async () => {
    let attempts = 0;
    const app = createClient({
      features: [
        restFeature({
          fetch: async () => {
            attempts++;
            return Response.json({ retry_after: 0 }, { status: 429 });
          },
        }),
      ],
    });
    await expect(app.rest.GET("/users/@me")).rejects.toMatchObject({
      status: 429,
    });
    expect(attempts).toBe(1);
  });

  test("feature definitions are reusable with isolated per-client state", () => {
    const feature = defineFeature({
      name: "counter",
      create: () => ({
        count: 0,
        increment() {
          this.count++;
        },
      }),
    });
    const observer = defineFeature({
      name: "observer",
      requires: [feature],
      create: (ctx) => ({ read: () => ctx.count }),
    });
    const features = clientFeatures([feature, observer]);
    const first = createClient({ features });
    const second = createClient({ features });
    first.increment();
    expect(first.count).toBe(1);
    expect(first.read()).toBe(1);
    expect(second.count).toBe(0);
    second.count = 4;
    expect(second.read()).toBe(4);
  });

  test("object selections include typed symbol keys", () => {
    const key = Symbol("rest");
    const app = createClient({
      features: { [key]: restFeature(), tasks: tasksFeature() },
    });
    expect(typeof app.rest.GET).toBe("function");
    expect(app.tasks.size).toBe(0);
  });

  test("live getters preserve later command registrations", async () => {
    const features = clientFeatures([
      restFeature(),
      interactionsFeature(),
      commandsFeature(),
    ]);
    const first = createClient({ features });
    const second = createClient({ features });
    first.register(
      createCommand({ name: "ping", description: "Ping" }).handler(
        async ({ ctx }) => {
          await ctx.reply("late");
        },
      ),
    );
    expect(first.commands).toHaveLength(1);
    expect(second.commands).toHaveLength(0);
    const dispatch = first.router.dispatch(slash());
    expect(await dispatch.response).toMatchObject({
      data: { content: "late" },
    });
    await dispatch.completion;
  });

  test("validates missing dependencies and conflicts before initializing any feature", () => {
    let initialized = false;
    const sentinel = defineFeature({
      name: "sentinel",
      create: () => {
        initialized = true;
        return {};
      },
    });
    expect(() => runtime([sentinel, tasksFeature()])).toThrow(
      "requires feature: rest",
    );
    const incompatible = defineFeature({
      name: "gateway",
      conflicts: ["http"],
      create: () => ({}),
    });
    expect(() =>
      runtime([
        sentinel,
        restFeature(),
        interactionsFeature(),
        httpFeature(),
        incompatible,
      ]),
    ).toThrow("Conflicting features");
    expect(initialized).toBe(false);
  });

  test("rejects duplicate features, dependency cycles, and API collisions", () => {
    expect(() => runtime([restFeature(), restFeature()])).toThrow(
      "Duplicate feature: rest",
    );
    const first = defineFeature({
      name: "first",
      requires: [featureContract<"second", object>("second")],
      create: () => ({}),
    });
    const second = defineFeature({
      name: "second",
      requires: [first],
      create: () => ({}),
    });
    expect(() => runtime([first, second])).toThrow("Cyclic feature dependency");
    expect(() =>
      runtime([
        defineFeature({ name: "bad", create: () => ({ shutdown() {} }) }),
      ]),
    ).toThrow("Feature API collision: shutdown");
    expect(() =>
      runtime([
        defineFeature({ name: "a", create: () => ({ value: 1 }) }),
        defineFeature({ name: "b", create: () => ({ value: 2 }) }),
      ]),
    ).toThrow("Feature API collision: value");
    expect(() =>
      runtime([defineFeature({ name: "bad", create: () => new Map() })]),
    ).toThrow("plain API object");
  });

  test("cleans up in reverse dependency order and joins concurrent shutdowns", async () => {
    const calls: string[] = [];
    const first = defineFeature({
      name: "first",
      create: ({ onShutdown }) => {
        onShutdown(async () => {
          await Bun.sleep(1);
          calls.push("first");
        });
        return {};
      },
    });
    const second = defineFeature({
      name: "second",
      requires: [first],
      create: ({ onShutdown }) => {
        onShutdown(() => {
          calls.push("second");
        });
        return {};
      },
    });
    const app = createClient({ features: [second, first] });
    await Promise.all([app.shutdown(), app.shutdown()]);
    expect(calls).toEqual(["second", "first"]);
  });

  test("cleanup continues when another feature fails", async () => {
    let stopped = false;
    const app = createClient({
      features: [
        defineFeature({
          name: "good",
          create: ({ onShutdown }) => {
            onShutdown(() => {
              stopped = true;
            });
            return {};
          },
        }),
        defineFeature({
          name: "bad",
          create: ({ onShutdown }) => {
            onShutdown(() => {
              throw new Error("cleanup");
            });
            return {};
          },
        }),
      ],
    });
    await expect(app.shutdown()).rejects.toBeInstanceOf(AggregateError);
    expect(stopped).toBe(true);
    expect(() => runtime([{} as AnyFeature])).toThrow(FeatureError);
  });
});
