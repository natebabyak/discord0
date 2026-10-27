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
        s: 42,
        d: {
          session_id: "session",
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
      session_start_limit: { remaining: 10, reset_after: 1000 },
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
      d: { token: "secret", session_id: "session", seq: 44 },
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
