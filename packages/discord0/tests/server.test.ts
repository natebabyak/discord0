import { beforeAll, describe, expect, test } from "bun:test";

import { InteractionType } from "discord-api-types/v10";

import { Discord } from "../src";
import { createREST } from "../src/rest/create-rest";
import { restKey } from "../src/rest/internal";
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
  return new Discord({
    publicKey,
    [restKey]: createREST({
      fetch: async () => {
        throw new Error("Unexpected network call");
      },
    }),
  });
}

describe("signed HTTP interactions", () => {
  test("app.fetch routes commands, verifies signatures, and keeps invocation hooks separate", async () => {
    const app = new Discord({ publicKey, token: "test-token" });
    app.command("ping", "Ping", () => "Pong!");
    const first: Promise<void>[] = [];
    const second: Promise<void>[] = [];
    // fetch is bound, so hosts can take it off the app.
    const { fetch } = app;
    const responses = await Promise.all([
      fetch(await signed(slash()), {
        waitUntil: (promise) => {
          first.push(promise);
        },
      }),
      fetch(await signed(slash()), {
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
  });

  test("reads the public key from the environment when serving", async () => {
    const previous = process.env.DISCORD_PUBLIC_KEY;
    delete process.env.DISCORD_PUBLIC_KEY;
    try {
      const app = new Discord().command("ping", "Ping", () => "env");
      expect(
        (await app.fetch(new Request("https://example.com/"))).status,
      ).toBe(404);
      await expect(app.fetch(await signed(slash()))).rejects.toThrow(
        "DISCORD_PUBLIC_KEY",
      );
      process.env.DISCORD_PUBLIC_KEY = publicKey;
      const later = new Discord().command("ping", "Ping", () => "env");
      expect(await (await later.fetch(await signed(slash()))).json()).toEqual({
        type: 4,
        data: { content: "env" },
      });
    } finally {
      if (previous === undefined) delete process.env.DISCORD_PUBLIC_KEY;
      else process.env.DISCORD_PUBLIC_KEY = previous;
    }
  });

  test("returns an inline pong and an inline command response", async () => {
    const handler = router().command("ping", "Ping", () => "Pong! 🎉").fetch;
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
    const handler = router().fetch;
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
    const handler = router().fetch;
    for (const payload of [
      "{",
      null,
      { type: 99 },
      { ...slash(), data: { name: "ping", type: 1, options: [{}] } },
    ]) {
      expect((await handler(await signed(payload))).status).toBe(400);
    }
    const small = new Discord({ publicKey, maxBodyBytes: 10 }).fetch;
    expect((await small(await signed(slash()))).status).toBe(413);
    expect(
      (await handler(new Request("https://example.com/elsewhere"))).status,
    ).toBe(404);
    expect(
      (await handler(new Request("https://example.com/interactions"))).status,
    ).toBe(405);
  });

  test("tracks async hooks without delaying the acknowledgement", async () => {
    const release = deferred<void>();
    const pending: Promise<void>[] = [];
    const seen: string[] = [];
    const app = router()
      .beforeHandle(async () => {
        seen.push("before");
        await release.promise;
        seen.push("before settled");
        throw new Error("before hook failed");
      })
      .command("ping", "Ping", () => {
        seen.push("command");
        throw new Error("command failed");
      })
      .onError(async () => {
        await release.promise;
        seen.push("error settled");
        throw new Error("error hook failed");
      })
      .afterHandle(async () => {
        await release.promise;
        seen.push("after settled");
        throw new Error("after hook failed");
      });
    const response = await app.fetch(await signed(slash()), {
      waitUntil: (completion) => void pending.push(completion),
    });
    expect(response.status).toBe(200);
    expect(seen).toEqual(["before", "command"]);
    expect(pending).toHaveLength(1);
    release.resolve();
    await Promise.all(pending);
    expect(seen).toEqual([
      "before",
      "command",
      "before settled",
      "error settled",
      "after settled",
    ]);
  });

  test("acknowledges slow work and keeps the invocation alive", async () => {
    const release = deferred<void>();
    const edited = deferred<void>();
    const lifetimes: Promise<void>[] = [];
    const app = new Discord({
      publicKey,
      autoDeferAfterMs: 5,
      [restKey]: createREST({
        fetch: async (request) => {
          expect(request.method).toBe("PATCH");
          expect(await request.json()).toEqual({ content: "done" });
          edited.resolve();
          return Response.json({ id: "message" });
        },
      }),
    }).command("ping", "Ping", async () => {
      await release.promise;
      return "done";
    });
    const response = await app.fetch(await signed(slash()), {
      waitUntil(completion) {
        lifetimes.push(completion);
      },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ type: 5, data: { flags: 64 } });
    expect(lifetimes).toHaveLength(1);
    release.resolve();
    await Promise.all(lifetimes);
    await edited.promise;
  });

  test("serves a custom path", async () => {
    const app = new Discord({ publicKey, path: "/discord" }).command(
      "ping",
      "Ping",
      () => "ok",
    );
    const request = await signed(slash());
    expect((await app.fetch(request)).status).toBe(404);
    const moved = await signed(slash());
    expect(
      (
        await app.fetch(
          new Request("https://example.com/discord", {
            method: "POST",
            headers: moved.headers,
            body: await moved.text(),
          }),
        )
      ).status,
    ).toBe(200);
  });
});
