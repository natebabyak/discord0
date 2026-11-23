import { describe, expect, test } from "bun:test";

import { createREST } from "../src/rest/create-rest";
import { DiscordAPIError } from "../src/rest/discord-api-error";
import { MemoryRateLimitStore } from "../src/rest/rate-limits/store";
import { deferred } from "./fixtures";

const channel = "100000000000000001";
const params = { path: { channel_id: channel } };

describe("Discord REST", () => {
  test("authenticates bot routes, preserves JSON bodies, and parses 204", async () => {
    const requests: Request[] = [];
    const rest = createREST({
      token: "secret",
      fetch: async (request) => {
        requests.push(request);
        if (request.method === "DELETE")
          return new Response(null, { status: 204 });
        expect(await request.json()).toEqual({ content: "hello" });
        return Response.json({ id: "message" });
      },
    });
    const result = await rest.POST("/channels/{channel_id}/messages", {
      params,
      body: { content: "hello" },
    });
    expect(result.data?.id).toBe("message");
    expect(requests[0]?.headers.get("Authorization")).toBe("Bot secret");
    expect(requests[0]?.redirect).toBe("error");
    const deleted = await rest.DELETE(
      "/channels/{channel_id}/messages/{message_id}",
      {
        params: {
          path: { channel_id: channel, message_id: "100000000000000002" },
        },
      },
    );
    expect(deleted.data).toBeUndefined();
  });

  test("token-authenticated callbacks and webhooks omit the bot token", async () => {
    const rest = createREST({
      token: "secret",
      fetch: async (request) => {
        expect(request.headers.get("Authorization")).toBeNull();
        return new Response(null, { status: 204 });
      },
    });
    await rest.POST(
      "/interactions/{interaction_id}/{interaction_token}/callback",
      {
        params: {
          path: { interaction_id: channel, interaction_token: "token" },
        },
        body: { type: 4, data: { content: "hi" } },
      },
    );
    await rest.GET("/webhooks/{webhook_id}/{webhook_token}", {
      params: { path: { webhook_id: channel, webhook_token: "token" } },
    });
  });

  test("replays 429 bodies and honors fractional retry_after", async () => {
    let attempts = 0;
    const started = Date.now();
    const rest = createREST({
      offsetMs: 0,
      fetch: async (request) => {
        expect(await request.json()).toEqual({ content: "hello" });
        return ++attempts === 1
          ? Response.json(
              { retry_after: 0.03, global: false },
              { status: 429, headers: { "X-RateLimit-Bucket": "messages" } },
            )
          : Response.json({ id: "ok" });
      },
    });
    await rest.POST("/channels/{channel_id}/messages", {
      params,
      body: { content: "hello" },
    });
    expect(attempts).toBe(2);
    expect(Date.now() - started).toBeGreaterThanOrEqual(25);
  });

  test("bounds retries and exposes structured errors without replaying 403/5xx", async () => {
    for (const status of [403, 429, 500]) {
      let attempts = 0;
      const rest = createREST({
        maxRetries: 1,
        offsetMs: 0,
        fetch: async () => {
          attempts++;
          return Response.json(
            {
              code: 50013,
              message: "No access",
              errors: { content: "invalid" },
              retry_after: 0,
            },
            { status },
          );
        },
      });
      const error = await rest
        .GET("/channels/{channel_id}", { params })
        .catch((error: unknown) => error);
      expect(error).toBeInstanceOf(DiscordAPIError);
      expect(error).toMatchObject({
        status,
        code: 50013,
        discordMessage: "No access",
        errors: { content: "invalid" },
        request: `GET /channels/${channel}`,
      });
      expect((error as Error).message).toStartWith(
        `[DISCORD_API_ERROR] No access (HTTP ${status}, code 50013, GET /channels/${channel})`,
      );
      expect((error as DiscordAPIError).hint).toContain("lacks a permission");
      expect(attempts).toBe(status === 429 ? 2 : 1);
    }
  });

  test("shared bucket hashes coordinate methods, while major IDs stay independent", async () => {
    let calls = 0;
    let exhaustedAt = 0;
    const rest = createREST({
      offsetMs: 0,
      fetch: async () => {
        calls++;
        const exhausted = calls === 3;
        if (exhausted) exhaustedAt = Date.now();
        if (calls === 5)
          expect(Date.now() - exhaustedAt).toBeGreaterThanOrEqual(25);
        return Response.json(
          {},
          {
            headers: {
              "X-RateLimit-Bucket": "shared",
              "X-RateLimit-Remaining": exhausted ? "0" : "1",
              "X-RateLimit-Reset-After": "0.03",
            },
          },
        );
      },
    });
    await rest.GET("/channels/{channel_id}", { params });
    await rest.PATCH("/channels/{channel_id}", {
      params,
      body: { name: "test" },
    });
    await rest.GET("/channels/{channel_id}", { params });
    await rest.GET("/channels/{channel_id}", {
      params: { path: { channel_id: "100000000000000009" } },
    });
    await rest.PATCH("/channels/{channel_id}", {
      params,
      body: { name: "next" },
    });
    expect(calls).toBe(5);
  });

  test("global limits delay other bot routes but allow interaction callbacks", async () => {
    const limited = deferred<void>();
    let attempts = 0;
    let started = 0;
    const rest = createREST({
      offsetMs: 0,
      fetch: async (request) => {
        if (request.url.endsWith("/channels/" + channel) && attempts++ === 0) {
          started = Date.now();
          limited.resolve();
          return Response.json(
            { retry_after: 0.06, global: true },
            { status: 429 },
          );
        }
        if (request.url.endsWith("/users/@me"))
          expect(Date.now() - started).toBeGreaterThanOrEqual(50);
        if (request.url.endsWith("/callback"))
          expect(Date.now() - started).toBeLessThan(50);
        return Response.json({});
      },
    });
    const first = rest.GET("/channels/{channel_id}", { params });
    await limited.promise;
    // Let the first response update global state before starting unrelated routes.
    await Bun.sleep(5);
    const other = rest.GET("/users/@me");
    await rest.POST(
      "/interactions/{interaction_id}/{interaction_token}/callback",
      {
        params: {
          path: { interaction_id: channel, interaction_token: "token" },
        },
        body: { type: 4 },
      },
    );
    await Promise.all([first, other]);
  });

  test("cancels rate limit waits and leaves the queue usable", async () => {
    let attempts = 0;
    const rest = createREST({
      offsetMs: 0,
      fetch: async () => {
        attempts++;
        return Response.json(
          {},
          {
            headers: {
              "X-RateLimit-Remaining": "0",
              "X-RateLimit-Reset-After": "0.05",
            },
          },
        );
      },
    });
    await rest.GET("/channels/{channel_id}", { params });
    const controller = new AbortController();
    const waiting = rest.GET("/channels/{channel_id}", {
      params,
      signal: controller.signal,
    });
    setTimeout(() => controller.abort(new Error("cancelled")), 5);
    await expect(waiting).rejects.toThrow("cancelled");
    await rest.GET("/channels/{channel_id}", { params });
    expect(attempts).toBe(2);
  });

  test("reports non-JSON API errors and blocks alternate origins", async () => {
    const rest = createREST({
      fetch: async () => new Response("upstream failed", { status: 502 }),
    });
    await expect(rest.GET("/users/@me")).rejects.toMatchObject({
      status: 502,
      code: undefined,
    });
    await expect(
      rest.GET("/users/@me", { baseUrl: "https://example.com" }),
    ).rejects.toThrow("Discord REST requests");
  });

  test("cancels requests while queued behind an unfinished request", async () => {
    const release = deferred<void>();
    const entered = deferred<void>();
    let calls = 0;
    const rest = createREST({
      fetch: async () => {
        calls++;
        entered.resolve();
        await release.promise;
        return Response.json({});
      },
    });
    const first = rest.GET("/channels/{channel_id}", { params });
    await entered.promise;
    const controller = new AbortController();
    const queued = rest.GET("/channels/{channel_id}", {
      params,
      signal: controller.signal,
    });
    controller.abort(new Error("queued cancellation"));
    await expect(queued).rejects.toThrow("queued cancellation");
    expect(calls).toBe(1);
    release.resolve();
    await first;
    await rest.GET("/channels/{channel_id}", { params });
    expect(calls).toBe(2);
  });

  test("preserves multipart file bodies across rate limit retries", async () => {
    let calls = 0;
    const rest = createREST({
      offsetMs: 0,
      fetch: async (request) => {
        expect(request.headers.get("Content-Type")).toStartWith(
          "multipart/form-data; boundary=",
        );
        const form = await request.formData();
        expect(form.get("payload_json")).toBe('{"content":"file"}');
        const file = form.get("files[0]");
        expect(file).toBeInstanceOf(Blob);
        if (file instanceof Blob) expect(await file.text()).toBe("hello");
        return ++calls === 1
          ? Response.json({ retry_after: 0 }, { status: 429 })
          : Response.json({ id: "message" });
      },
    });
    await rest.POST("/channels/{channel_id}/messages", {
      params,
      body: { content: "file" },
      bodySerializer: (body) => {
        const form = new FormData();
        form.append("payload_json", JSON.stringify(body));
        form.append("files[0]", new Blob(["hello"]), "hello.txt");
        return form;
      },
    });
    expect(calls).toBe(2);
  });
});

test("REST proactively limits bot requests globally while allowing interaction callbacks", async () => {
  const times: number[] = [];
  const firstBatch = deferred<void>();
  const rest = createREST({
    token: "secret",
    offsetMs: 0,
    fetch: async (request) => {
      if (request.url.endsWith("/callback"))
        return new Response(null, { status: 204 });
      times.push(Date.now());
      if (times.length === 50) firstBatch.resolve();
      return Response.json({ id: "ok" });
    },
  });
  const requests = Array.from({ length: 51 }, (_, i) =>
    rest.GET("/channels/{channel_id}", {
      params: { path: { channel_id: String(100000000000000000n + BigInt(i)) } },
    }),
  );
  await firstBatch.promise;
  expect(times).toHaveLength(50);
  await rest.POST(
    "/interactions/{interaction_id}/{interaction_token}/callback",
    {
      params: { path: { interaction_id: channel, interaction_token: "token" } },
      body: { type: 4, data: { content: "hello" } },
    },
  );
  expect(times).toHaveLength(50);
  await Promise.all(requests);
  expect(times).toHaveLength(51);
  expect(times[50]! - times[0]!).toBeGreaterThanOrEqual(1000);
});

test("two clients sharing one store respect a single global cap", async () => {
  const store = new MemoryRateLimitStore();
  const times: number[] = [];
  const firstBatch = deferred<void>();
  const fetch = async () => {
    times.push(Date.now());
    if (times.length === 50) firstBatch.resolve();
    return Response.json({ id: "ok" });
  };
  const left = createREST({ store, offsetMs: 0, fetch });
  const right = createREST({ store, offsetMs: 0, fetch });
  const requests = Array.from({ length: 51 }, (_, i) => {
    const rest = i % 2 === 0 ? left : right;
    return rest.GET("/channels/{channel_id}", {
      params: {
        path: { channel_id: String(100000000000000000n + BigInt(i)) },
      },
    });
  });
  await firstBatch.promise;
  expect(times).toHaveLength(50);
  const early = times.filter((time) => time - times[0]! < 1000);
  expect(early).toHaveLength(50);
  await Promise.all(requests);
  expect(times).toHaveLength(51);
  expect(times[50]! - times[0]!).toBeGreaterThanOrEqual(1000);
});
