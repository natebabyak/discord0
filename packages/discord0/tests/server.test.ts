import { beforeAll, describe, expect, test } from "bun:test";

import { InteractionType } from "discord-api-types/v10";

import {
  cloudflareAdapter,
  commandsFeature,
  createApp,
  createClient,
  createCommand,
  createInteractionHandler,
  createREST,
  httpFeature,
  interactionsFeature,
  netlifyAdapter,
  vercelAdapter,
} from "../src";
import { createTestApp } from "./create-test-app";
import { base, deferred, slash } from "./fixtures";

let keys: CryptoKeyPair;
let publicKey: string;
beforeAll(async () => {
  const generated = await crypto.subtle.generateKey("Ed25519", true, [
    "sign",
    "verify",
  ]);
  if (!("privateKey" in generated))
    throw new Error("Expected an Ed25519 key pair");
  keys = generated;
  publicKey = Buffer.from(
    await crypto.subtle.exportKey("raw", keys.publicKey),
  ).toString("hex");
});

async function signed(
  body: unknown,
  timestamp = Math.floor(Date.now() / 1000).toString(),
): Promise<Request> {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  const signature = await crypto.subtle.sign(
    "Ed25519",
    keys.privateKey,
    new TextEncoder().encode(timestamp + text),
  );
  return new Request("https://example.com/interactions", {
    method: "POST",
    body: text,
    headers: {
      "x-signature-ed25519": Buffer.from(signature).toString("hex"),
      "x-signature-timestamp": timestamp,
    },
  });
}

function router() {
  return createTestApp(
    createREST({
      fetch: async () => {
        throw new Error("Unexpected network call");
      },
    }),
  );
}

describe("signed HTTP interactions", () => {
  test("createApp routes commands, verifies signatures, and keeps invocation hooks separate", async () => {
    const app = createApp({
      publicKey,
      botToken: "test-token",
      commands: [
        createCommand({ name: "ping", description: "Ping" }).handler(
          async ({ ctx }) => {
            await ctx.reply("Pong!");
          },
        ),
      ],
    });
    const first: Promise<void>[] = [];
    const second: Promise<void>[] = [];
    const responses = await Promise.all([
      app.fetch(await signed(slash()), {
        waitUntil: (promise) => {
          first.push(promise);
        },
      }),
      app.fetch(await signed(slash()), {
        waitUntil: (promise) => {
          second.push(promise);
        },
      }),
    ]);
    for (const response of responses) {
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        type: 4,
        data: { content: "Pong!" },
      });
    }
    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
    expect(first[0]).not.toBe(second[0]);
    await Promise.all([...first, ...second]);
    expect(
      (
        await app.fetch(
          new Request("https://example.com/interactions", {
            method: "POST",
            body: "{}",
          }),
        )
      ).status,
    ).toBe(401);
    expect(app.commands.map((command) => command.data.name)).toEqual(["ping"]);
    await app.shutdown();
  });
  test("selected HTTP and command features compose a signed fetch endpoint", async () => {
    const app = createClient({
      rest: {
        fetch: async () => {
          throw new Error("Unexpected network call");
        },
      },
      features: {
        http: httpFeature({ publicKey }),
        commands: commandsFeature({
          commands: [
            createCommand({ name: "ping", description: "Ping" }).handler(
              async ({ ctx }) => {
                await ctx.reply("feature response");
              },
            ),
          ],
        }),
        interactions: interactionsFeature(),
      },
    });
    const response = await app.fetch(await signed(slash()));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      type: 4,
      data: { content: "feature response" },
    });
    expect(app).not.toHaveProperty("startServer");
    await app.shutdown();
  });
  test("returns an inline pong and an inline command response", async () => {
    const instance = router().register(
      createCommand({ name: "ping", description: "Ping" }).handler(
        async ({ ctx }) => {
          await ctx.reply("Pong! 🎉");
        },
      ),
    );
    const handler = createInteractionHandler(instance.router, { publicKey });
    const ping = await handler(
      await signed({ ...base, type: InteractionType.Ping }),
    );
    expect(ping.status).toBe(200);
    expect(await ping.json()).toEqual({ type: 1 });
    const response = await handler(await signed(slash()));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      type: 4,
      data: { content: "Pong! 🎉" },
    });
  });

  test("rejects missing/malformed/tampered signatures and old signed requests", async () => {
    const handler = createInteractionHandler(router().router, { publicKey });
    const valid = await signed(slash());
    const tampered = new Request(valid.url, {
      method: "POST",
      headers: valid.headers,
      body: JSON.stringify({ ...slash(), token: "tampered" }),
    });
    expect((await handler(tampered)).status).toBe(401);
    expect(
      (await handler(new Request(valid.url, { method: "POST", body: "{}" })))
        .status,
    ).toBe(401);
    const malformed = await signed(slash());
    malformed.headers.set("x-signature-ed25519", "z".repeat(128));
    expect((await handler(malformed)).status).toBe(401);
    expect(
      (
        await handler(
          await signed(slash(), Math.floor(Date.now() / 1000 - 600).toString()),
        )
      ).status,
    ).toBe(401);
  });

  test("rejects signed bad JSON, invalid payloads, and oversized bodies", async () => {
    const handler = createInteractionHandler(router().router, { publicKey });
    for (const payload of [
      "{",
      null,
      { type: 99 },
      { ...slash(), data: { name: "ping", type: 1, options: [{}] } },
    ]) {
      expect((await handler(await signed(payload))).status).toBe(400);
    }
    const small = createInteractionHandler(router().router, {
      publicKey,
      maxBodyBytes: 10,
    });
    expect((await small(await signed(slash()))).status).toBe(413);
    expect(
      (await handler(new Request("https://example.com/elsewhere"))).status,
    ).toBe(404);
    expect(
      (await handler(new Request("https://example.com/interactions"))).status,
    ).toBe(405);
  });

  test.each(["fetch", "cloudflare", "vercel", "netlify"])(
    "%s acknowledges slow work and keeps the invocation alive",
    async (provider) => {
      const release = deferred<void>();
      const edited = deferred<void>();
      const lifetimes: Promise<void>[] = [];
      const rest = createREST({
        fetch: async (request) => {
          expect(request.method).toBe("PATCH");
          expect(await request.json()).toEqual({ content: "done" });
          edited.resolve();
          return Response.json({ id: "message" });
        },
      });
      const instance = createTestApp(rest, {
        autoDeferAfterMs: 5,
      }).register(
        createCommand({ name: "ping", description: "Ping" }).handler(
          async ({ ctx }) => {
            await release.promise;
            await ctx.reply("done");
          },
        ),
      );
      const app = {
        fetch: createInteractionHandler(instance.router, { publicKey }),
      };
      const execution = {
        waitUntil(completion: Promise<void>) {
          expect(this).toBe(execution);
          lifetimes.push(completion);
        },
      };
      const handler = (request: Request) => {
        if (provider === "cloudflare")
          return cloudflareAdapter(app).fetch(request, {}, execution);
        if (provider === "netlify")
          return netlifyAdapter(app)(request, execution);
        if (provider === "vercel")
          return vercelAdapter(app, (promise) =>
            execution.waitUntil(promise),
          ).fetch(request);
        return app.fetch(request, execution);
      };
      const response = await handler(await signed(slash()));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ type: 5, data: { flags: 64 } });
      expect(lifetimes).toHaveLength(1);
      release.resolve();
      await Promise.all(lifetimes);
      await edited.promise;
    },
  );
});
