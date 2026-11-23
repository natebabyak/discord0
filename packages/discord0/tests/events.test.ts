import { beforeAll, expect, spyOn, test } from "bun:test";

import { Discord, type DiscordEvent, EventContext } from "../src";
import { createREST } from "../src/rest/create-rest";
import { restKey } from "../src/rest/internal";
import { channel, deferred, originalMessage, user } from "./fixtures";

let keys: CryptoKeyPair;
let publicKey: string;
beforeAll(async () => {
  keys = (await crypto.subtle.generateKey("Ed25519", true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  publicKey = Buffer.from(
    await crypto.subtle.exportKey("raw", keys.publicKey),
  ).toString("hex");
});

async function signed(
  body: unknown,
  {
    path = "/events",
    timestamp = Math.floor(Date.now() / 1000).toString(),
  } = {},
): Promise<Request> {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  const signature = await crypto.subtle.sign(
    "Ed25519",
    keys.privateKey,
    new TextEncoder().encode(timestamp + text),
  );
  return new Request(`https://bot.example${path}`, {
    method: "POST",
    body: text,
    headers: {
      "x-signature-ed25519": Buffer.from(signature).toString("hex"),
      "x-signature-timestamp": timestamp,
    },
  });
}

const authorized = {
  version: 1,
  application_id: "123",
  type: 1,
  event: {
    type: "APPLICATION_AUTHORIZED",
    timestamp: "2026-11-22T12:00:00.000000+00:00",
    data: { integration_type: 0, user, scopes: ["applications.commands"] },
  },
} satisfies DiscordEvent;

const ping = { version: 1, application_id: "123", type: 0 };

/** Collects `waitUntil` promises, as a serverless host would. */
function execution() {
  const pending: Promise<void>[] = [];
  return {
    pending,
    waitUntil: (promise: Promise<void>) => void pending.push(promise),
  };
}

test("a signed APPLICATION_AUTHORIZED event reaches its typed handler", async () => {
  const seen: EventContext<"APPLICATION_AUTHORIZED">[] = [];
  const app = new Discord({ publicKey }).event(
    "APPLICATION_AUTHORIZED",
    (c) => {
      // Typed from discord-api-types: no casts needed.
      const name: string = c.data.user.username;
      const scopes: string[] = c.data.scopes;
      expect(name).toBe(user.username);
      expect(scopes).toEqual(["applications.commands"]);
      seen.push(c);
    },
  );
  const host = execution();
  const response = await app.fetch(await signed(authorized), host);
  expect(response.status).toBe(204);
  expect(await response.text()).toBe("");
  await Promise.all(host.pending);
  expect(seen).toHaveLength(1);
  expect(seen[0]).toBeInstanceOf(EventContext);
  expect(seen[0]!.type).toBe("APPLICATION_AUTHORIZED");
  expect(seen[0]!.applicationId).toBe("123");
  expect(seen[0]!.timestamp.toISOString()).toBe("2026-11-22T12:00:00.000Z");
});

test("answers 204 before the handler finishes, and finishes it through waitUntil", async () => {
  const gate = deferred<void>();
  let done = false;
  const app = new Discord({ publicKey }).event(
    "APPLICATION_DEAUTHORIZED",
    async () => {
      await gate.promise;
      done = true;
    },
  );
  const host = execution();
  const response = await app.fetch(
    await signed({
      ...ping,
      type: 1,
      event: {
        type: "APPLICATION_DEAUTHORIZED",
        timestamp: authorized.event.timestamp,
        data: { user },
      },
    }),
    host,
  );
  expect(response.status).toBe(204);
  expect(done).toBe(false);
  expect(host.pending).toHaveLength(1);
  gate.resolve();
  await Promise.all(host.pending);
  expect(done).toBe(true);
});

test("answers Discord's PING with 204 and runs no handler", async () => {
  let calls = 0;
  const app = new Discord({ publicKey }).event("APPLICATION_AUTHORIZED", () => {
    calls++;
  });
  const host = execution();
  const response = await app.fetch(await signed(ping), host);
  expect(response.status).toBe(204);
  expect(host.pending).toHaveLength(0);
  expect(calls).toBe(0);
});

test("rejects unsigned, stale, oversized, and malformed requests", async () => {
  const app = new Discord({ publicKey, maxBodyBytes: 2048 }).event(
    "APPLICATION_AUTHORIZED",
    () => {},
  );
  const valid = await signed(authorized);
  const forged = new Request(valid.url, {
    method: "POST",
    headers: valid.headers,
    body: JSON.stringify({ ...authorized, application_id: "999" }),
  });
  expect((await app.fetch(forged)).status).toBe(401);
  expect(
    (
      await app.fetch(
        new Request("https://bot.example/events", { method: "POST" }),
      )
    ).status,
  ).toBe(401);
  expect(
    (await app.fetch(await signed(authorized, { timestamp: "1000" }))).status,
  ).toBe(401);
  expect((await app.fetch(await signed("x".repeat(4096)))).status).toBe(413);
  expect((await app.fetch(await signed("{"))).status).toBe(400);
  for (const body of [
    { ...ping, version: 2 },
    { ...ping, application_id: "app" },
    { ...ping, type: 2 },
    { ...ping, type: 1 },
    { ...authorized, event: { ...authorized.event, data: {} } },
    {
      ...authorized,
      event: { type: "ENTITLEMENT_CREATE", timestamp: "", data: null },
    },
    // An interaction PING is not an event.
    { type: 1, id: "1", application_id: "123", token: "t", version: 1 },
  ])
    expect((await app.fetch(await signed(body))).status).toBe(400);
  expect(
    (await app.fetch(new Request("https://bot.example/events"))).status,
  ).toBe(405);
});

test("answers 204 to event types without a handler", async () => {
  const app = new Discord({ publicKey }).event("ENTITLEMENT_CREATE", () => {});
  const host = execution();
  const response = await app.fetch(await signed(authorized), host);
  expect(response.status).toBe(204);
  await Promise.all(host.pending);
});

test("serves /events only once an event handler is registered", async () => {
  const app = new Discord({ publicKey });
  expect(app.events).toBeUndefined();
  expect((await app.fetch(await signed(ping))).status).toBe(404);
  app.event("APPLICATION_AUTHORIZED", () => {});
  expect(app.events).toEqual({
    path: "/events",
    types: ["APPLICATION_AUTHORIZED"],
  });
  expect((await app.fetch(await signed(ping))).status).toBe(204);
});

test("serves events at a custom eventsPath, apart from interactions", async () => {
  const app = new Discord({ publicKey, eventsPath: "/discord/events" }).event(
    "APPLICATION_AUTHORIZED",
    () => {},
  );
  expect(app.events?.path).toBe("/discord/events");
  expect(
    (await app.fetch(await signed(ping, { path: "/discord/events" }))).status,
  ).toBe(204);
  expect((await app.fetch(await signed(ping))).status).toBe(404);
  // The interactions endpoint does not take event bodies.
  expect(
    (await app.fetch(await signed(ping, { path: "/interactions" }))).status,
  ).toBe(400);
  expect(() => new Discord({ eventsPath: "/interactions" })).toThrow(
    "eventsPath must differ",
  );
  expect(() => new Discord({ eventsPath: "events" })).toThrow(
    "eventsPath must be an absolute path",
  );
});

test("runs every handler for a type, including mounted sub-apps', and logs failures", async () => {
  const calls: string[] = [];
  const billing = new Discord().event("ENTITLEMENT_CREATE", () => {
    calls.push("billing");
  });
  const app = new Discord({ publicKey })
    .event("ENTITLEMENT_CREATE", (c) => {
      calls.push(`main ${c.data.sku_id}`);
      throw new Error("boom");
    })
    .route(billing);
  expect(app.events?.types).toEqual(["ENTITLEMENT_CREATE"]);
  const error = spyOn(console, "error").mockImplementation(() => {});
  try {
    const host = execution();
    const response = await app.fetch(
      await signed({
        ...ping,
        type: 1,
        event: {
          type: "ENTITLEMENT_CREATE",
          timestamp: authorized.event.timestamp,
          data: { id: "1", sku_id: "2", application_id: "123", type: 8 },
        },
      }),
      host,
    );
    expect(response.status).toBe(204);
    await Promise.all(host.pending);
    expect(calls).toEqual(["main 2", "billing"]);
    expect(error).toHaveBeenCalledTimes(1);
    expect(String(error.mock.calls[0]![0])).toContain(
      "[HANDLER_FAILED] A handler for the ENTITLEMENT_CREATE event threw",
    );
  } finally {
    error.mockRestore();
  }
});

test("dispatchEvent runs handlers directly and rejects on failure", async () => {
  const app = new Discord().event("APPLICATION_AUTHORIZED", (c) => {
    if (c.data.guild) throw new Error("no guilds");
  });
  await app.dispatchEvent(authorized);
  await app.dispatchEvent(ping as DiscordEvent);
  await expect(
    app.dispatchEvent({
      ...authorized,
      event: {
        ...authorized.event,
        data: { ...authorized.event.data, guild: {} as never },
      },
    }),
  ).rejects.toThrow("no guilds");
  await expect(app.dispatchEvent({} as DiscordEvent)).rejects.toThrow(
    "Invalid webhook event body",
  );
});

test("posts to Discord from a handler", async () => {
  const requests: Request[] = [];
  const app = new Discord({
    publicKey,
    [restKey]: createREST({
      token: "bot-token",
      fetch: async (request) => {
        requests.push(request);
        return Response.json(originalMessage);
      },
    }),
  }).event("APPLICATION_AUTHORIZED", (c) =>
    c.send(channel.id, `Welcome, ${c.data.user.username}!`),
  );
  await app.dispatchEvent(authorized);
  expect(requests).toHaveLength(1);
  expect(new URL(requests[0]!.url).pathname).toBe(
    `/api/v10/channels/${channel.id}/messages`,
  );
  expect(await requests[0]!.json()).toEqual({
    content: `Welcome, ${user.username}!`,
  });
});

test("checks registrations and reserves the events path", () => {
  const app = new Discord();
  expect(() => app.event("application_authorized", () => {})).toThrow(
    "Invalid event type",
  );
  expect(() => app.event("APPLICATION_AUTHORIZED", "nope" as never)).toThrow(
    "needs a handler",
  );
  // Types without typed data are accepted, with `unknown` data.
  app.event("LOBBY_MESSAGE_CREATE", (c) => {
    const data: unknown = c.data;
    void data;
  });
  expect(() => app.webhook("/events", { verify: false }, () => {})).toThrow(
    "is the events endpoint",
  );
  const sub = new Discord().webhook(
    "/hooks/discord",
    { verify: false },
    () => {},
  );
  expect(() =>
    new Discord({ eventsPath: "/hooks/discord" }).route(sub),
  ).toThrow("is the events endpoint");
});
