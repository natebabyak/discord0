import { describe, expect, test } from "bun:test";

import {
  type AnyFeature,
  clientFeatures,
  commandsFeature,
  createClient,
  createCommand,
  createREST,
  FeatureError,
  httpFeature,
  interactionsFeature,
  tasksFeature,
} from "../src";
import { defineFeature, featureContract } from "../src/features/define";
import type { FeatureInput } from "../src/features/types";
import { slash } from "./fixtures";

function runtime(features: Record<string, AnyFeature>) {
  return createClient({ features });
}

describe("feature composition", () => {
  test("an empty feature object has core REST and no optional APIs", async () => {
    const app = createClient({ features: {} });
    expect(Object.keys(app).sort()).toEqual(["features", "rest", "shutdown"]);
    expect(app.features).toEqual({});
    expect(Object.isFrozen(app.features)).toBe(true);
    expect(typeof app.rest.GET).toBe("function");
    await app.shutdown();
  });

  test("feature selections must be plain objects, including at runtime", () => {
    for (const input of [[], [tasksFeature()], null, new Map(), "tasks"])
      expect(() =>
        createClient({ features: input as unknown as FeatureInput }),
      ).toThrow("features must be a plain object");
  });

  test("selected APIs and frozen feature snapshots preserve aliases", async () => {
    const jobs = tasksFeature();
    const features = clientFeatures({ jobs });
    const app = createClient({ features });
    expect(app.features).toEqual({ jobs });
    expect(app.features).not.toBe(features);
    expect(Object.isFrozen(app.features)).toBe(true);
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

  test("dependencies initialize independently of object order with core rate limiting", async () => {
    let attempts = 0;
    const app = createClient({
      rest: {
        fetch: async () =>
          ++attempts === 1
            ? Response.json({ retry_after: 0 }, { status: 429 })
            : Response.json({ id: "ok" }),
      },
      features: {
        commands: commandsFeature({
          commands: [
            createCommand({ name: "ping", description: "Ping" }).handler(
              async ({ ctx }) => {
                await ctx.reply("Pong!");
              },
            ),
          ],
        }),
        interactions: interactionsFeature(),
      },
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

  test("core REST always schedules requests and bounds rate limit retries", async () => {
    let attempts = 0;
    const app = createClient({
      features: {},
      rest: {
        maxRetries: 1,
        offsetMs: 0,
        fetch: async () => {
          attempts++;
          return Response.json({ retry_after: 0 }, { status: 429 });
        },
      },
    });
    await expect(app.rest.GET("/users/@me")).rejects.toMatchObject({
      status: 429,
    });
    expect(attempts).toBe(2);
  });

  test("an initialized REST client is shared with selected features", async () => {
    const rest = createREST({
      fetch: async () => Response.json({ id: "shared" }),
    });
    const observer = defineFeature({
      name: "observer",
      create: (ctx) => ({ readREST: () => ctx.rest }),
    });
    const app = createClient({ rest, features: { observer } });
    expect(app.rest).toBe(rest);
    expect(app.readREST()).toBe(rest);
    expect((await app.rest.GET("/users/@me")).data?.id).toBe("shared");
  });

  test("feature definitions are reusable with isolated per-client state", () => {
    const counter = defineFeature({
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
      requires: [counter],
      create: (ctx) => ({ read: () => ctx.count }),
    });
    const features = clientFeatures({ counter, observer });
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
    const key = Symbol("tasks");
    const jobs = tasksFeature();
    const app = createClient({ features: { [key]: jobs } });
    expect(app.features[key]).toBe(jobs);
    expect(app.tasks.size).toBe(0);
  });

  test("live getters preserve later command registrations", async () => {
    const features = clientFeatures({
      interactions: interactionsFeature(),
      commands: commandsFeature(),
    });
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
    expect(() => runtime({ sentinel, commands: commandsFeature() })).toThrow(
      "requires feature: interactions",
    );
    const incompatible = defineFeature({
      name: "incompatible",
      conflicts: ["http"],
      create: () => ({}),
    });
    expect(() =>
      runtime({
        sentinel,
        interactions: interactionsFeature(),
        http: httpFeature(),
        incompatible,
      }),
    ).toThrow("Conflicting features");
    expect(initialized).toBe(false);
  });

  test("rejects duplicate features, dependency cycles, and API collisions", () => {
    expect(() =>
      runtime({ jobs: tasksFeature(), duplicate: tasksFeature() }),
    ).toThrow("Duplicate feature: tasks");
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
    expect(() => runtime({ first, second })).toThrow(
      "Cyclic feature dependency",
    );
    for (const key of ["shutdown", "rest"])
      expect(() =>
        runtime({
          bad: defineFeature({
            name: "bad",
            create: () => ({ [key]: () => {} }),
          }),
        }),
      ).toThrow(`Feature API collision: ${key}`);
    expect(() =>
      runtime({
        a: defineFeature({ name: "a", create: () => ({ value: 1 }) }),
        b: defineFeature({ name: "b", create: () => ({ value: 2 }) }),
      }),
    ).toThrow("Feature API collision: value");
    expect(() =>
      runtime({ bad: defineFeature({ name: "bad", create: () => new Map() }) }),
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
    const app = createClient({ features: { second, first } });
    await Promise.all([app.shutdown(), app.shutdown()]);
    expect(calls).toEqual(["second", "first"]);
  });

  test("cleanup continues when another feature fails", async () => {
    let stopped = false;
    const app = createClient({
      features: {
        good: defineFeature({
          name: "good",
          create: ({ onShutdown }) => {
            onShutdown(() => {
              stopped = true;
            });
            return {};
          },
        }),
        bad: defineFeature({
          name: "bad",
          create: ({ onShutdown }) => {
            onShutdown(() => {
              throw new Error("cleanup");
            });
            return {};
          },
        }),
      },
    });
    await expect(app.shutdown()).rejects.toBeInstanceOf(AggregateError);
    expect(stopped).toBe(true);
    expect(() => runtime({ invalid: {} as AnyFeature })).toThrow(FeatureError);
  });
});
