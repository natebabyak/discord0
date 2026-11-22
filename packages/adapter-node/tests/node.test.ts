import { afterEach, expect, test } from "bun:test";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import type { FetchApplication } from "discord0";

import { type DiscordServer, node, serve } from "../src";

const servers: DiscordServer[] = [];
const raw: Server[] = [];
afterEach(async () => {
  for (const server of servers.splice(0)) await server.close();
  for (const server of raw.splice(0))
    await new Promise((resolve) => server.close(resolve));
});

/** An app that defers work until the test releases it. */
function deferring() {
  const { promise: work, resolve: finish } = Promise.withResolvers<void>();
  const app: FetchApplication = {
    async fetch(request, execution) {
      execution!.waitUntil(work);
      return Response.json({
        url: request.url,
        method: request.method,
        signature: request.headers.get("x-signature-ed25519"),
        body: await request.text(),
      });
    },
  };
  return { app, finish };
}

async function listen(app: FetchApplication) {
  const handler = node(app);
  const server = createServer(handler);
  raw.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return { handler, origin: `http://127.0.0.1:${port}` };
}

test("rebuilds the request and tracks waitUntil work", async () => {
  const { app, finish } = deferring();
  const { handler, origin } = await listen(app);
  const response = await fetch(`${origin}/interactions?a=1`, {
    method: "POST",
    headers: { "x-signature-ed25519": "ab" },
    body: '{"type":1}',
  });
  expect(await response.json()).toEqual({
    url: `${origin}/interactions?a=1`,
    method: "POST",
    signature: "ab",
    body: '{"type":1}',
  });
  let idle = false;
  const waiting = handler.idle().then(() => {
    idle = true;
  });
  await Bun.sleep(5);
  expect(idle).toBe(false);
  finish();
  await waiting;
  expect(idle).toBe(true);
});

test("writes status, headers, cookies, and empty bodies", async () => {
  const { origin } = await listen({
    fetch(request) {
      if (request.method === "GET") return new Response(null, { status: 404 });
      const headers = new Headers({ "content-type": "text/plain" });
      headers.append("set-cookie", "a=1");
      headers.append("set-cookie", "b=2");
      return new Response("created", { status: 201, headers });
    },
  });
  const created = await fetch(origin, { method: "POST" });
  expect(created.status).toBe(201);
  expect(created.headers.get("content-type")).toBe("text/plain");
  expect(created.headers.getSetCookie()).toEqual(["a=1", "b=2"]);
  expect(await created.text()).toBe("created");
  const missing = await fetch(origin);
  expect(missing.status).toBe(404);
  expect(await missing.text()).toBe("");
});

test("answers 500 when the app throws", async () => {
  const original = console.error;
  console.error = () => {};
  try {
    const { origin } = await listen({
      fetch() {
        throw new Error("boom");
      },
    });
    expect((await fetch(origin)).status).toBe(500);
  } finally {
    console.error = original;
  }
});

test("serves over HTTP and drains deferred work on close", async () => {
  const { app, finish } = deferring();
  const server = await serve(app, {
    port: 0,
    hostname: "127.0.0.1",
    signals: false,
  });
  expect(server.url.hostname).toBe("127.0.0.1");
  const response = await fetch(new URL("/interactions", server.url), {
    method: "POST",
    body: "x",
  });
  expect(((await response.json()) as { body: string }).body).toBe("x");
  let closed = false;
  const closing = server.close().then(() => {
    closed = true;
  });
  await Bun.sleep(5);
  expect(closed).toBe(false);
  finish();
  await closing;
  expect(closed).toBe(true);
});

test("serves webhook routes on the same server and logs their URLs", async () => {
  const { Discord } = await import("discord0");
  const app = new Discord()
    .webhook(
      "/webhooks/github",
      { verify: false },
      (c) => new Response(`got ${c.text()}`),
    )
    .event("APPLICATION_AUTHORIZED", () => {});
  const lines: string[] = [];
  const log = console.log;
  console.log = (...args: unknown[]) => lines.push(args.join(" "));
  let server: DiscordServer;
  try {
    server = await serve(app, {
      port: 0,
      hostname: "127.0.0.1",
      signals: false,
    });
  } finally {
    console.log = log;
  }
  servers.push(server);
  const response = await fetch(new URL("/webhooks/github", server.url), {
    method: "POST",
    body: "push",
  });
  expect(await response.text()).toBe("got push");
  expect(lines).toContain(
    `Webhook listening at ${new URL("/webhooks/github", server.url)}`,
  );
  expect(lines).toContain(
    `Webhook events listening at ${new URL("/events", server.url)}`,
  );
});
