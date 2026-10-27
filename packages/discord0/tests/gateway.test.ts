import { defineFeature } from "../src/features/define";
import { expect, test } from "bun:test";

import type { GatewaySendPayload } from "discord-api-types/v10";

import {
  commandsFeature,
  createClient,
  createCommand,
  createREST,
  Gateway,
  GatewayDispatchEvents,
  gatewayFeature,
  GatewayOpcodes,
  type GatewaySocket,
  interactionsFeature,
} from "../src";
import { createTestApp } from "./create-test-app";
import { deferred, slash } from "./fixtures";

class Socket implements GatewaySocket {
  readyState = 1;
  readonly sent: GatewaySendPayload[] = [];
  readonly messages: ((event: { data: unknown }) => void)[] = [];
  readonly closes: ((event: { code: number; reason: string }) => void)[] = [];
  readonly errors: (() => void)[] = [];
  constructor(readonly autoAck = true) {}
  addEventListener(
    type: "message",
    listener: (event: { data: unknown }) => void,
  ): void;
  addEventListener(
    type: "close",
    listener: (event: { code: number; reason: string }) => void,
  ): void;
  addEventListener(type: "error", listener: () => void): void;
  addEventListener(type: string, listener: unknown): void {
    if (type === "message")
      this.messages.push(listener as (event: { data: unknown }) => void);
    if (type === "close")
      this.closes.push(
        listener as (event: { code: number; reason: string }) => void,
      );
    if (type === "error") this.errors.push(listener as () => void);
  }
  send(data: string): void {
    const packet = JSON.parse(data) as GatewaySendPayload;
    this.sent.push(packet);
    if (packet.op === GatewayOpcodes.Heartbeat && this.autoAck)
      this.receive({ op: 11 });
    if (packet.op === GatewayOpcodes.Identify)
      this.receive({
        op: 0,
        t: "READY",
        s: 42 + (packet.d.shard?.[0] ?? 0),
        d: {
          session_id: `session-${packet.d.shard?.[0] ?? 0}`,
          resume_gateway_url: "wss://resume.discord.gg/",
        },
      });
    if (packet.op === GatewayOpcodes.Resume)
      this.receive({ op: 0, t: "RESUMED", s: 43 });
  }
  close(code = 1000, reason = ""): void {
    if (this.readyState === 3) return;
    this.readyState = 3;
    for (const listener of this.closes) listener({ code, reason });
  }
  receive(payload: unknown): void {
    for (const listener of this.messages)
      listener({ data: JSON.stringify(payload) });
  }
}

function rest(callback?: (request: Request) => Promise<Response>) {
  return createREST({
    token: "secret",
    fetch:
      callback ??
      (async () =>
        Response.json({
          url: "wss://gateway.discord.gg/",
          shards: 1,
          session_start_limit: {
            remaining: 10,
            total: 1000,
            reset_after: 1000,
            max_concurrency: 1,
          },
        })),
  });
}

test("Gateway identifies, resumes using its session URL/sequence, and routes interactions", async () => {
  const sockets: Socket[] = [];
  const urls: string[] = [];
  const resumed = deferred<void>();
  const replied = deferred<unknown>();
  const api = rest(async (request) => {
    if (request.url.endsWith("/callback")) {
      replied.resolve(await request.json());
      return new Response(null, { status: 204 });
    }
    return Response.json({
      url: "wss://gateway.discord.gg/",
      shards: 1,
      session_start_limit: { total: 1000, remaining: 10, reset_after: 1000, max_concurrency: 1 },
    });
  });
  const app = createClient({
    features: [
      defineFeature({ name: "rest", create: () => ({ rest: api }) }),
      interactionsFeature(),
      commandsFeature({
        commands: [
          createCommand({ name: "ping", description: "Ping" }).handler(
            async ({ ctx }) => {
              await ctx.reply("Pong!");
            },
          ),
        ],
      }),
      gatewayFeature({
        token: "secret",
        onDispatch: (packet) => {
          if (packet.t === GatewayDispatchEvents.Resumed) resumed.resolve();
        },
        createWebSocket: (url) => {
          urls.push(url);
          const socket = new Socket();
          sockets.push(socket);
          queueMicrotask(() =>
            socket.receive({ op: 10, d: { heartbeat_interval: 1000 } }),
          );
          return socket;
        },
      }),
    ],
  });
  try {
    await app.startGateway();
    expect(sockets[0]?.sent[0]).toMatchObject({
      op: 2,
      d: { token: "secret", intents: 0, properties: { browser: "discord0" } },
    });
    sockets[0]?.receive({ op: 0, t: "INTERACTION_CREATE", s: 44, d: slash() });
    expect(await replied.promise).toEqual({
      type: 4,
      data: { content: "Pong!" },
    });
    sockets[0]?.receive({ op: 7 });
    await resumed.promise;
    expect(urls[1]).toBe("wss://resume.discord.gg/?v=10&encoding=json");
    expect(sockets[1]?.sent[0]).toEqual({
      op: 6,
      d: { token: "secret", session_id: "session-0", seq: 44 },
    });
  } finally {
    await app.shutdown();
  }
  expect(sockets.every((socket) => socket.readyState === 3)).toBe(true);
});

test("Gateway detects missing heartbeat ACKs and reconnects", async () => {
  const sockets: Socket[] = [];
  const lost = deferred<void>();
  const gateway = new Gateway(rest(), createTestApp(rest()).router, "secret", {
    createWebSocket: () => {
      const socket = new Socket(false);
      sockets.push(socket);
      socket.addEventListener("close", ({ reason }) => {
        if (reason === "Heartbeat ACK timed out") lost.resolve();
      });
      queueMicrotask(() =>
        socket.receive({ op: 10, d: { heartbeat_interval: 5 } }),
      );
      return socket;
    },
  });
  try {
    await gateway.connect();
    await lost.promise;
    expect(sockets[0]?.sent.some((packet) => packet.op === 1)).toBe(true);
  } finally {
    await gateway.stop();
  }
});

test("Gateway stops on fatal authentication close codes", async () => {
  const errors: unknown[] = [];
  let socket: Socket | undefined;
  const api = rest();
  const gateway = new Gateway(api, createTestApp(api).router, "bad-token", {
    onError: (error) => {
      errors.push(error);
    },
    createWebSocket: () => {
      socket = new Socket();
      queueMicrotask(() => socket?.close(4004, "Authentication failed"));
      return socket;
    },
  });
  await expect(gateway.connect()).rejects.toMatchObject({ closeCode: 4004 });
  await gateway.stop();
  expect(errors).toHaveLength(1);
});

function shardedREST(shards: number, remaining = 10, maxConcurrency = shards) {
  return rest(async () => Response.json({
    url: "wss://gateway.discord.gg/",
    shards,
    session_start_limit: {
      total: 1000, remaining, reset_after: 1000, max_concurrency: maxConcurrency,
    },
  }));
}

test("Gateway automatically starts recommended shards in Identify concurrency buckets", async () => {
  const api = shardedREST(3, 10, 2);
  const sockets: Socket[] = [];
  const identified: { shard: [number, number]; time: number }[] = [];
  const firstBatch = deferred<void>();
  class TimedSocket extends Socket {
    override send(data: string): void {
      const packet = JSON.parse(data) as GatewaySendPayload;
      if (packet.op === GatewayOpcodes.Identify) {
        identified.push({ shard: packet.d.shard!, time: Date.now() });
        if (identified.length === 2) firstBatch.resolve();
      }
      super.send(data);
    }
  }
  const gateway = new Gateway(api, createTestApp(api).router, "secret", {
    createWebSocket: () => {
      const socket = new TimedSocket();
      sockets.push(socket);
      queueMicrotask(() => socket.receive({ op: 10, d: { heartbeat_interval: 60_000 } }));
      return socket;
    },
  });
  try {
    let started = false;
    const start = gateway.connect().then(() => { started = true; });
    await firstBatch.promise;
    expect(sockets).toHaveLength(2);
    expect(started).toBe(false);
    await start;
    expect(identified.map(({ shard }) => shard)).toEqual([[0, 3], [1, 3], [2, 3]]);
    expect(identified[2]!.time - identified[0]!.time).toBeGreaterThanOrEqual(5000);
  } finally {
    await gateway.stop();
  }
  expect(sockets.every((socket) => socket.readyState === 3)).toBe(true);
}, 10_000);

test("Gateway shards resume their own sessions without using Identify budget", async () => {
  const api = shardedREST(2, 2);
  const sockets: Socket[] = [];
  const resumed = deferred<void>();
  let resumes = 0;
  const gateway = new Gateway(api, createTestApp(api).router, "secret", {
    onDispatch: (packet) => {
      if (packet.t === GatewayDispatchEvents.Resumed && ++resumes === 2) resumed.resolve();
    },
    createWebSocket: () => {
      const socket = new Socket();
      sockets.push(socket);
      queueMicrotask(() => socket.receive({ op: 10, d: { heartbeat_interval: 60_000 } }));
      return socket;
    },
  });
  try {
    await gateway.connect();
    sockets[0]!.receive({ op: 7 });
    sockets[1]!.receive({ op: 7 });
    await resumed.promise;
    expect(sockets).toHaveLength(4);
    expect(sockets.slice(2).map((socket) => socket.sent[0])).toEqual([
      { op: 6, d: { token: "secret", session_id: "session-0", seq: 42 } },
      { op: 6, d: { token: "secret", session_id: "session-1", seq: 43 } },
    ]);
  } finally {
    await gateway.stop();
  }
});

test.each([0, 1])("Gateway refreshes an exhausted shared session budget (remaining=%i)", async (remaining) => {
  let metadataCalls = 0;
  const metadataTimes: number[] = [];
  const sockets: Socket[] = [];
  const api = rest(async () => {
    metadataTimes.push(Date.now());
    return Response.json({
      url: "wss://gateway.discord.gg/",
      shards: 2,
      session_start_limit: {
        total: 2, remaining: metadataCalls++ === 0 ? remaining : 2,
        reset_after: 30, max_concurrency: 2,
      },
    });
  });
  const gateway = new Gateway(api, createTestApp(api).router, "secret", {
    createWebSocket: () => {
      const socket = new Socket();
      sockets.push(socket);
      queueMicrotask(() => socket.receive({ op: 10, d: { heartbeat_interval: 60_000 } }));
      return socket;
    },
  });
  try {
    await gateway.connect();
    expect(metadataCalls).toBe(2);
    expect(metadataTimes[1]! - metadataTimes[0]!).toBeGreaterThanOrEqual(30);
    expect(sockets).toHaveLength(2);
  } finally {
    await gateway.stop();
  }
});

test("Gateway shutdown cancels queued shard starts", async () => {
  const api = shardedREST(2, 10, 1);
  const sockets: Socket[] = [];
  const ready = deferred<void>();
  const gateway = new Gateway(api, createTestApp(api).router, "secret", {
    onDispatch: () => ready.resolve(),
    createWebSocket: () => {
      const socket = new Socket();
      sockets.push(socket);
      queueMicrotask(() => socket.receive({ op: 10, d: { heartbeat_interval: 60_000 } }));
      return socket;
    },
  });
  const start = gateway.connect().catch((error: unknown) => error);
  await ready.promise;
  await gateway.stop();
  expect(await start).toMatchObject({ message: "Gateway stopped" });
  expect(sockets).toHaveLength(1);
  expect(sockets[0]!.readyState).toBe(3);
});

test("Gateway re-identifies a lost shard through the shared concurrency bucket", async () => {
  const api = shardedREST(2);
  const sockets: Socket[] = [];
  const times: number[] = [];
  const reidentified = deferred<void>();
  class TimedSocket extends Socket {
    override send(data: string): void {
      const packet = JSON.parse(data) as GatewaySendPayload;
      if (packet.op === GatewayOpcodes.Identify && packet.d.shard?.[0] === 0)
        times.push(Date.now());
      super.send(data);
    }
  }
  let readyCount = 0;
  const gateway = new Gateway(api, createTestApp(api).router, "secret", {
    onDispatch: (packet) => {
      if (packet.t === GatewayDispatchEvents.Ready && ++readyCount === 3) reidentified.resolve();
    },
    createWebSocket: () => {
      const socket = new TimedSocket();
      sockets.push(socket);
      queueMicrotask(() => socket.receive({ op: 10, d: { heartbeat_interval: 60_000 } }));
      return socket;
    },
  });
  try {
    await gateway.connect();
    sockets[0]!.close(4009, "Session timed out");
    await reidentified.promise;
    expect(times[1]! - times[0]!).toBeGreaterThanOrEqual(5000);
    expect(sockets).toHaveLength(3);
    expect(sockets[1]!.readyState).toBe(1);
    expect(sockets[2]!.sent[0]).toMatchObject({ op: 2, d: { shard: [0, 2] } });
  } finally {
    await gateway.stop();
  }
}, 10_000);

test("a fatal shard error stops its siblings", async () => {
  const api = shardedREST(2);
  const sockets: Socket[] = [];
  const errors: unknown[] = [];
  const gateway = new Gateway(api, createTestApp(api).router, "bad-token", {
    onError: (error) => { errors.push(error); },
    createWebSocket: () => {
      const socket = new Socket();
      sockets.push(socket);
      const id = sockets.length - 1;
      queueMicrotask(() => {
        if (id === 1) socket.close(4004, "Authentication failed");
        else socket.receive({ op: 10, d: { heartbeat_interval: 60_000 } });
      });
      return socket;
    },
  });
  await expect(gateway.connect()).rejects.toMatchObject({ closeCode: 4004 });
  await gateway.stop();
  expect(sockets).toHaveLength(2);
  expect(sockets.every((socket) => socket.readyState === 3)).toBe(true);
  expect(errors).toHaveLength(1);
});

test("Gateway enforces the per-connection outbound rate limit", async () => {
  const api = shardedREST(1);
  let socket: Socket | undefined;
  const gateway = new Gateway(api, createTestApp(api).router, "secret", {
    createWebSocket: () => {
      socket = new Socket();
      queueMicrotask(() => socket!.receive({ op: 10, d: { heartbeat_interval: 60_000 } }));
      return socket;
    },
  });
  try {
    await gateway.connect();
    for (let i = 0; i < 120; i++) socket!.receive({ op: 1 });
    expect(socket!.sent).toHaveLength(120);
    expect(socket!.readyState).toBe(3);
  } finally {
    await gateway.stop();
  }
});

test.each([
  { shards: 0 },
  { shards: 1.5 },
  { session_start_limit: { total: 2, remaining: 3, reset_after: 1, max_concurrency: 1 } },
  { session_start_limit: { total: 2, remaining: 2, reset_after: 1, max_concurrency: 0 } },
])("Gateway rejects invalid shard/session metadata: %j", async (invalid) => {
  const api = rest(async () => Response.json({
    url: "wss://gateway.discord.gg/", shards: 1,
    session_start_limit: { total: 2, remaining: 2, reset_after: 1, max_concurrency: 1 },
    ...invalid,
  }));
  const gateway = new Gateway(api, createTestApp(api).router, "secret", { onError: () => {} });
  await expect(gateway.connect()).rejects.toThrow("invalid Gateway shard or session limits");
  await gateway.stop();
});


test("Gateway carries pending Identify reservations across session-budget refreshes", async () => {
  let metadataCalls = 0;
  const firstSocket = deferred<Socket>();
  const refreshed = deferred<void>();
  const sockets: Socket[] = [];
  const api = rest(async () => {
    if (++metadataCalls === 2) refreshed.resolve();
    return Response.json({
      url: "wss://gateway.discord.gg/", shards: 2,
      session_start_limit: { total: 2, remaining: 1, reset_after: 10, max_concurrency: 2 },
    });
  });
  const gateway = new Gateway(api, createTestApp(api).router, "secret", {
    createWebSocket: () => {
      const socket = new Socket();
      sockets.push(socket);
      if (sockets.length === 1) firstSocket.resolve(socket);
      else queueMicrotask(() => socket.receive({ op: 10, d: { heartbeat_interval: 60_000 } }));
      return socket;
    },
  });
  const start = gateway.connect();
  try {
    const socket = await firstSocket.promise;
    await refreshed.promise;
    // The refreshed quota cannot also be spent while this handshake owns it.
    expect(sockets).toHaveLength(1);
    socket.receive({ op: 10, d: { heartbeat_interval: 60_000 } });
    await start;
    expect(sockets).toHaveLength(2);
    expect(metadataCalls).toBeGreaterThanOrEqual(3);
  } finally {
    await gateway.stop();
  }
});
