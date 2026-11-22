import { afterEach, expect, test } from "bun:test";

import type { FetchApplication } from "discord0";

import { bun, type DiscordServer, serve } from "../src";

const servers: DiscordServer[] = [];
afterEach(async () => {
  for (const server of servers.splice(0)) await server.close();
});

/** An app that defers work until the test releases it. */
function deferring() {
  const { promise: work, resolve: finish } = Promise.withResolvers<void>();
  const app: FetchApplication = {
    async fetch(request, execution) {
      execution!.waitUntil(work);
      return Response.json({ url: request.url, body: await request.text() });
    },
  };
  return { app, finish };
}

test("passes requests through and tracks waitUntil work", async () => {
  const { app, finish } = deferring();
  const handler = bun(app);
  const response = await handler.fetch(
    new Request("http://bot.test/interactions", { method: "POST", body: "x" }),
  );
  expect(await response.json()).toEqual({
    url: "http://bot.test/interactions",
    body: "x",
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

test("logs rejected waitUntil work instead of failing", async () => {
  const errors: unknown[] = [];
  const original = console.error;
  console.error = (error: unknown) => errors.push(error);
  try {
    const handler = bun({
      fetch(_request, execution) {
        execution!.waitUntil(Promise.reject(new Error("boom")));
        return new Response();
      },
    });
    await handler.fetch(new Request("http://bot.test/"));
    await handler.idle();
  } finally {
    console.error = original;
  }
  expect(errors).toEqual([new Error("boom")]);
});

test("serves over HTTP and drains deferred work on close", async () => {
  const { app, finish } = deferring();
  const server = await serve(app, { port: 0, signals: false });
  const response = await fetch(new URL("/interactions?a=1", server.url), {
    method: "POST",
    body: '{"type":1}',
  });
  expect(await response.json()).toEqual({
    url: new URL("/interactions?a=1", server.url).href,
    body: '{"type":1}',
  });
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
