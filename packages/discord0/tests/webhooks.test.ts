import { beforeAll, expect, spyOn, test } from "bun:test";

import { InteractionType } from "discord-api-types/v10";

import { Discord, verifyHmac, WebhookContext } from "../src";
import { createREST } from "../src/rest/create-rest";
import { restKey } from "../src/rest/internal";
import { channel, originalMessage } from "./fixtures";

const secret = "github-secret";
const github = verifyHmac({
  secret,
  header: "x-hub-signature-256",
  prefix: "sha256=",
});

async function hmac(body: string, key = secret, encoding = "hex") {
  const imported = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = Buffer.from(
    await crypto.subtle.sign("HMAC", imported, new TextEncoder().encode(body)),
  );
  return signature.toString(encoding as BufferEncoding);
}

async function signedPush(body: string, path = "/webhooks/github") {
  return new Request(`https://bot.example${path}`, {
    method: "POST",
    body,
    headers: { "x-hub-signature-256": `sha256=${await hmac(body)}` },
  });
}

/** An app whose REST calls are recorded and answered with a message. */
function recordingApp(requests: Request[], respond?: Promise<void>) {
  return new Discord({
    publicKey,
    [restKey]: createREST({
      token: "bot-token",
      fetch: async (request) => {
        requests.push(request);
        await respond;
        return Response.json(originalMessage);
      },
    }),
  });
}

let publicKey: string;
beforeAll(async () => {
  const keys = (await crypto.subtle.generateKey("Ed25519", true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  publicKey = Buffer.from(
    await crypto.subtle.exportKey("raw", keys.publicKey),
  ).toString("hex");
});

test("an HMAC-verified request reaches the handler, which returns a Response", async () => {
  const seen: WebhookContext[] = [];
  const app = new Discord({ publicKey }).webhook(
    "/webhooks/github",
    { verify: github },
    (c) => {
      seen.push(c);
      return Response.json(
        { ref: c.json<{ ref: string }>().ref },
        { status: 202 },
      );
    },
  );
  const body = JSON.stringify({ ref: "refs/heads/main" });
  const response = await app.fetch(await signedPush(body));
  expect(response.status).toBe(202);
  expect(await response.json()).toEqual({ ref: "refs/heads/main" });
  expect(seen[0]).toBeInstanceOf(WebhookContext);
  expect(seen[0]!.text()).toBe(body);
  expect(seen[0]!.url.pathname).toBe("/webhooks/github");
  expect(seen[0]!.method).toBe("POST");

  // A wrong secret, a tampered body, and a missing or malformed header are refused.
  for (const request of [
    new Request("https://bot.example/webhooks/github", {
      method: "POST",
      body,
      headers: { "x-hub-signature-256": `sha256=${await hmac(body, "wrong")}` },
    }),
    new Request("https://bot.example/webhooks/github", {
      method: "POST",
      body: `${body} `,
      headers: { "x-hub-signature-256": `sha256=${await hmac(body)}` },
    }),
    new Request("https://bot.example/webhooks/github", {
      method: "POST",
      body,
    }),
    new Request("https://bot.example/webhooks/github", {
      method: "POST",
      body,
      headers: { "x-hub-signature-256": `sha256=not-hex` },
    }),
    new Request("https://bot.example/webhooks/github", {
      method: "POST",
      body,
      headers: { "x-hub-signature-256": await hmac(body) },
    }),
  ]) {
    const refused = await app.fetch(request);
    expect(refused.status).toBe(401);
  }
  expect(seen).toHaveLength(1);
});

test("verifyHmac reads base64 signatures and a secret per request", async () => {
  const env: { secret?: string } = {};
  const app = new Discord().webhook(
    {
      path: "/hooks/shop",
      verify: verifyHmac({
        secret: () => env.secret,
        header: "x-shop-hmac",
        encoding: "base64",
      }),
    },
    () => new Response("ok"),
  );
  const request = async () =>
    app.fetch(
      new Request("https://bot.example/hooks/shop", {
        method: "POST",
        body: "{}",
        headers: { "x-shop-hmac": await hmac("{}", "shop", "base64") },
      }),
    );
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  const unset = await request();
  quiet.mockRestore();
  expect(unset.status).toBe(503);
  env.secret = "shop";
  expect(await (await request()).text()).toBe("ok");
});

test("unmatched paths 404 and /interactions keeps its Ed25519 check", async () => {
  const app = new Discord({ publicKey }).webhook(
    "/webhooks/github",
    { verify: github },
    () => new Response("hook"),
  );
  for (const path of [
    "/",
    "/webhooks",
    "/webhooks/github/",
    "/webhooks/gitlab",
  ])
    expect(
      (await app.fetch(new Request(`https://bot.example${path}`))).status,
    ).toBe(404);
  // A GitHub-signed body sent to /interactions still needs Discord's signature.
  const body = JSON.stringify({ type: InteractionType.Ping });
  const interaction = await app.fetch(await signedPush(body, "/interactions"));
  expect(interaction.status).toBe(401);
});

test("webhooks need no public key, and the interactions endpoint still does", async () => {
  const app = new Discord().webhook(
    "/health",
    { verify: false, methods: ["get", "HEAD"] },
    () => new Response("up"),
  );
  const response = await app.fetch(new Request("https://bot.example/health"));
  expect(await response.text()).toBe("up");
  await expect(
    app.fetch(
      new Request("https://bot.example/interactions", { method: "POST" }),
    ),
  ).rejects.toThrow("DISCORD_PUBLIC_KEY");
});

test("methods, body limits, verifier results, and handler failures map to responses", async () => {
  const errors: unknown[] = [];
  const log = console.error;
  console.error = (...args: unknown[]) => errors.push(args);
  try {
    const app = new Discord({ maxBodyBytes: 8 })
      .webhook("/none", { verify: () => true }, () => {})
      .webhook(
        "/teapot",
        { verify: () => new Response("no", { status: 418 }) },
        () => {
          throw new Error("unreachable");
        },
      )
      .webhook("/truthy", { verify: () => 1 as never }, () => {})
      .webhook(
        "/throws",
        {
          verify: () => {
            throw new Error("bad header");
          },
        },
        () => {},
      )
      .webhook("/broken", { verify: false }, () => {
        throw new Error("boom");
      })
      .webhook(
        "/big",
        { verify: false, maxBodyBytes: 32 },
        (c) => new Response(c.text()),
      );
    const post = (path: string, body = "x") =>
      app.fetch(
        new Request(`https://bot.example${path}`, { method: "POST", body }),
      );

    expect((await post("/none")).status).toBe(204);
    const get = await app.fetch(new Request("https://bot.example/none"));
    expect(get.status).toBe(405);
    expect(get.headers.get("allow")).toBe("POST");
    expect((await post("/none", "123456789")).status).toBe(413);
    expect(await (await post("/big", "123456789")).text()).toBe("123456789");
    expect((await post("/teapot")).status).toBe(418);
    expect((await post("/truthy")).status).toBe(401);
    expect((await post("/throws")).status).toBe(401);
    expect((await post("/broken")).status).toBe(500);
    expect(String(errors.flat())).toContain("bad header");
    expect(String(errors.flat())).toContain("boom");
  } finally {
    console.error = log;
  }
});

test("c.send and c.executeWebhook post through the app REST client", async () => {
  const requests: Request[] = [];
  const app = recordingApp(requests).webhook(
    "/webhooks/deploy",
    { verify: false },
    async (c) => {
      const sent: unknown = await c.send(channel.id, "Deployed");
      expect(sent).toEqual(originalMessage);
      await c.executeWebhook(
        "https://discord.com/api/webhooks/100000000000000009/hook-token",
        { content: "Via webhook", username: "CI" },
      );
      await c.executeWebhook({ id: "100000000000000010", token: "t" }, "Again");
      await expect(
        c.executeWebhook("https://example.com/api/webhooks/1/x", "No"),
      ).rejects.toThrow("Discord webhook URL");
      return new Response("sent");
    },
  );
  const response = await app.fetch(
    new Request("https://bot.example/webhooks/deploy", { method: "POST" }),
  );
  expect(await response.text()).toBe("sent");
  expect(requests.map((request) => request.url)).toEqual([
    `https://discord.com/api/v10/channels/${channel.id}/messages`,
    "https://discord.com/api/v10/webhooks/100000000000000009/hook-token?wait=true",
    "https://discord.com/api/v10/webhooks/100000000000000010/t?wait=true",
  ]);
  expect(requests[0]!.headers.get("authorization")).toBe("Bot bot-token");
  expect(await requests[0]!.json()).toEqual({ content: "Deployed" });
  // Webhook tokens authorize themselves; the bot token is never sent.
  expect(requests[1]!.headers.get("authorization")).toBeNull();
  expect(await requests[1]!.json()).toEqual({
    content: "Via webhook",
    username: "CI",
  });
  expect(await requests[2]!.json()).toEqual({ content: "Again" });
});

test("waitUntil keeps a post alive after the response is sent", async () => {
  const requests: Request[] = [];
  const release = Promise.withResolvers<void>();
  const app = recordingApp(requests, release.promise).webhook(
    "/webhooks/github",
    { verify: github },
    (c) => {
      c.waitUntil(c.send(channel.id, "Pushed"));
      return new Response(null, { status: 202 });
    },
  );
  const lifetimes: Promise<void>[] = [];
  const response = await app.fetch(await signedPush("{}"), {
    waitUntil: (promise) => lifetimes.push(promise),
  });
  // The response is ready while Discord hasn't answered yet.
  expect(response.status).toBe(202);
  expect(lifetimes).toHaveLength(1);
  let settled = false;
  void lifetimes[0]!.then(() => (settled = true));
  await Bun.sleep(1);
  expect(settled).toBe(false);
  release.resolve();
  await lifetimes[0];
  expect(requests).toHaveLength(1);

  // A failed post is logged, not left as an unhandled rejection.
  const errors: unknown[] = [];
  const log = console.error;
  console.error = (...args: unknown[]) => errors.push(args);
  try {
    const failing = new Discord().webhook("/fail", { verify: false }, (c) => {
      c.waitUntil(Promise.reject(new Error("Discord is down")));
    });
    const kept: Promise<void>[] = [];
    await failing.fetch(
      new Request("https://bot.example/fail", { method: "POST" }),
      {
        waitUntil: (promise) => kept.push(promise),
      },
    );
    await kept[0];
    expect(String(errors.flat())).toContain("Discord is down");
  } finally {
    console.error = log;
  }
});

test("registration checks paths, verify, handlers, and collisions", () => {
  const ok = () => new Response();
  const app = new Discord().webhook("/webhooks/a", { verify: false }, ok);
  for (const path of [
    "",
    "/",
    "webhooks",
    "/trailing/",
    "/double//slash",
    "/query?x=1",
    "/with space",
    "/../up",
    "/{param}",
  ])
    expect(() => app.webhook(path, { verify: false }, ok)).toThrow(
      "Invalid webhook path",
    );
  expect(() => app.webhook("/b", {} as never, ok)).toThrow("needs verify");
  expect(() => app.webhook("/b", { verify: true } as never, ok)).toThrow(
    "needs verify",
  );
  expect(() =>
    app.webhook("/b", { verify: false }, undefined as never),
  ).toThrow("needs a handler");
  expect(() => app.webhook("/b", { verify: false, methods: [] }, ok)).toThrow(
    "HTTP methods",
  );
  expect(() =>
    app.webhook("/b", { verify: false, maxBodyBytes: 0 }, ok),
  ).toThrow("maxBodyBytes");
  expect(() => app.webhook("/webhooks/a", { verify: false }, ok)).toThrow(
    "Duplicate webhook: /webhooks/a",
  );
  expect(() => app.webhook("/interactions", { verify: false }, ok)).toThrow(
    "interactions endpoint",
  );
  expect(() =>
    new Discord({ path: "/discord" }).webhook(
      "/discord",
      { verify: false },
      ok,
    ),
  ).toThrow("interactions endpoint");
  expect(app.webhooks).toEqual([{ path: "/webhooks/a", methods: ["POST"] }]);
});

test("mounted sub-apps contribute webhook routes, which must not collide", async () => {
  const hooks = new Discord().webhook(
    "/webhooks/stripe",
    { verify: false, methods: ["POST", "PUT"] },
    () => new Response("stripe"),
  );
  const app = new Discord()
    .webhook(
      "/webhooks/github",
      { verify: false },
      () => new Response("github"),
    )
    .route(
      "billing",
      "Billing",
      hooks.command("refund", "Refund", () => "ok"),
    );
  expect(app.webhooks).toEqual([
    { path: "/webhooks/github", methods: ["POST"] },
    { path: "/webhooks/stripe", methods: ["POST", "PUT"] },
  ]);
  const response = await app.fetch(
    new Request("https://bot.example/webhooks/stripe", { method: "PUT" }),
  );
  expect(await response.text()).toBe("stripe");
  const clash = new Discord().webhook(
    "/webhooks/github",
    { verify: false },
    () => {},
  );
  expect(() => app.route(clash)).toThrow("Duplicate webhook: /webhooks/github");
  expect(() => hooks.webhook("/late", { verify: false }, () => {})).toThrow(
    "sealed",
  );
});
