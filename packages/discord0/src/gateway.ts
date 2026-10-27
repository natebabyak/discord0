import {
  GatewayDispatchEvents,
  type GatewayDispatchPayload,
  GatewayOpcodes,
  type GatewayReceivePayload,
  type GatewaySendPayload,
} from "discord-api-types/v10";

import { DiscordAPIError, type DiscordREST } from "./client";
import type { InteractionRouter } from "./interactions";

export interface GatewaySocket {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  addEventListener(
    type: "message",
    listener: (event: { data: unknown }) => void,
  ): void;
  addEventListener(
    type: "close",
    listener: (event: { code: number; reason: string }) => void,
  ): void;
  addEventListener(type: "error", listener: () => void): void;
}

export interface GatewayOptions {
  intents?: number;
  shard?: [id: number, count: number];
  onDispatch?: (payload: GatewayDispatchPayload) => void | Promise<void>;
  onError?: (error: unknown) => void;
  createWebSocket?: (url: string) => GatewaySocket;
}

async function wait(ms: number, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  await new Promise<void>((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(
      () => {
        signal.removeEventListener("abort", abort);
        resolve();
      },
      Math.min(ms, 2_147_483_647),
    );
    signal.addEventListener("abort", abort, { once: true });
  });
}

export class GatewayError extends Error {
  constructor(
    message: string,
    readonly closeCode?: number,
  ) {
    super(message);
    this.name = "GatewayError";
  }
}

/** One Gateway connection, with heartbeat ACKs, reconnects, and resumable sessions. */
export class Gateway {
  readonly #controller = new AbortController();
  #socket: GatewaySocket | undefined;
  #session: { id: string; url: string } | undefined;
  #sequence: number | null = null;
  #nextIdentifyAt = 0;
  #ready: Promise<void> | undefined;
  #resolveReady: (() => void) | undefined;
  #rejectReady: ((error: unknown) => void) | undefined;
  #loop: Promise<void> | undefined;

  constructor(
    readonly rest: DiscordREST,
    readonly router: InteractionRouter,
    private readonly token: string,
    readonly options: GatewayOptions = {},
  ) {
    if (!token) throw new TypeError("A bot token is required for the Gateway");
    if (
      !Number.isSafeInteger(options.intents ?? 0) ||
      (options.intents ?? 0) < 0
    )
      throw new RangeError("Invalid Gateway intents");
    if (
      options.shard &&
      (!options.shard.every(Number.isSafeInteger) ||
        options.shard[0] < 0 ||
        options.shard[1] < 1 ||
        options.shard[0] >= options.shard[1])
    )
      throw new RangeError("Invalid Gateway shard");
  }

  connect(): Promise<void> {
    if (this.#controller.signal.aborted)
      return Promise.reject(new GatewayError("This Gateway has been stopped"));
    if (this.#ready) return this.#ready;
    this.#ready = new Promise<void>((resolve, reject) => {
      this.#resolveReady = resolve;
      this.#rejectReady = reject;
    });
    this.#loop = this.#run().catch((error: unknown) => {
      if (!this.#controller.signal.aborted) {
        this.#rejectReady?.(error);
        this.#report(error);
      }
    });
    return this.#ready;
  }

  async stop(): Promise<void> {
    this.#controller.abort(new GatewayError("Gateway stopped"));
    this.#rejectReady?.(this.#controller.signal.reason);
    this.#socket?.close(1000, "Shutdown");
    await this.#loop;
  }

  async #run(): Promise<void> {
    const signal = this.#controller.signal;
    let attempt = 0;
    while (!signal.aborted) {
      let url = this.#session?.url;
      if (!url) {
        const result = await this.rest
          .GET("/gateway/bot", { signal })
          .catch(async (error: unknown) => {
            if (
              signal.aborted ||
              (error instanceof DiscordAPIError &&
                (error.status === 401 || error.status === 403))
            )
              throw error;
            this.#report(error);
            await wait(
              Math.min(30_000, 1000 * 2 ** Math.min(attempt++, 5)),
              signal,
            );
            return undefined;
          });
        if (!result) continue;
        if (!result.data)
          throw new GatewayError("Discord did not return a Gateway URL");
        if (result.data.session_start_limit.remaining <= 0) {
          await wait(
            Math.max(1000, result.data.session_start_limit.reset_after),
            signal,
          );
          continue;
        }
        url = result.data.url;
        await wait(Math.max(0, this.#nextIdentifyAt - Date.now()), signal);
      }
      signal.throwIfAborted();
      const result = await this.#open(url);
      if (signal.aborted) break;
      if ([4004, 4010, 4011, 4012, 4013, 4014].includes(result.code)) {
        throw new GatewayError(
          `Discord closed the Gateway (${result.code}): ${result.reason}`,
          result.code,
        );
      }
      if ([1000, 1001, 4007, 4009].includes(result.code)) {
        this.#session = undefined;
        this.#sequence = null;
      }
      attempt = result.ready ? 0 : attempt + 1;
      await wait(
        result.delay ??
          Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5)) +
            Math.random() * 1000,
        signal,
      );
    }
  }

  #open(
    address: string,
  ): Promise<{ code: number; reason: string; ready: boolean; delay?: number }> {
    const url = new URL(address);
    if (url.protocol !== "wss:")
      throw new GatewayError("Discord Gateway URLs must use wss");
    url.searchParams.set("v", "10");
    url.searchParams.set("encoding", "json");
    const socket: GatewaySocket = (
      this.options.createWebSocket ?? ((url: string) => new WebSocket(url))
    )(url.href);
    this.#socket = socket;
    return new Promise((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      let acknowledged = true;
      let ready = false;
      let delay: number | undefined;
      let hello = false;
      const timeout = setTimeout(
        () => socket.close(4000, "Gateway handshake timed out"),
        15_000,
      );
      const send = (payload: GatewaySendPayload) => {
        if (socket.readyState === 1) socket.send(JSON.stringify(payload));
      };
      const heartbeat = () => {
        acknowledged = false;
        send({ op: GatewayOpcodes.Heartbeat, d: this.#sequence });
      };

      socket.addEventListener("message", (event) => {
        if (this.#socket !== socket || this.#controller.signal.aborted) return;
        try {
          if (typeof event.data !== "string") return;
          const decoded: unknown = JSON.parse(event.data);
          if (
            typeof decoded !== "object" ||
            decoded === null ||
            !("op" in decoded) ||
            typeof decoded.op !== "number"
          )
            throw new GatewayError("Invalid Gateway payload");
          // The TLS Gateway supplies Discord's discriminated payload union.
          const packet = decoded as GatewayReceivePayload;
          if (packet.op === GatewayOpcodes.Dispatch) this.#sequence = packet.s;
          switch (packet.op) {
            case GatewayOpcodes.Hello: {
              if (hello) break;
              hello = true;
              const interval = packet.d.heartbeat_interval;
              if (!Number.isFinite(interval) || interval <= 0)
                throw new GatewayError("Invalid heartbeat interval");
              const tick = () => {
                if (!acknowledged) {
                  socket.close(4000, "Heartbeat ACK timed out");
                  return;
                }
                heartbeat();
                timer = setTimeout(tick, interval);
              };
              timer = setTimeout(tick, Math.random() * interval);
              if (this.#session && this.#sequence !== null) {
                send({
                  op: GatewayOpcodes.Resume,
                  d: {
                    token: this.token,
                    session_id: this.#session.id,
                    seq: this.#sequence,
                  },
                });
              } else {
                this.#nextIdentifyAt = Date.now() + 5000;
                send({
                  op: GatewayOpcodes.Identify,
                  d: {
                    token: this.token,
                    intents: this.options.intents ?? 0,
                    properties: {
                      os: process.platform,
                      browser: "discord0",
                      device: "discord0",
                    },
                    ...(this.options.shard
                      ? { shard: this.options.shard }
                      : {}),
                  },
                });
              }
              break;
            }
            case GatewayOpcodes.Heartbeat:
              heartbeat();
              break;
            case GatewayOpcodes.HeartbeatAck:
              acknowledged = true;
              break;
            case GatewayOpcodes.Reconnect:
              delay = 0;
              socket.close(4000, "Discord requested reconnect");
              break;
            case GatewayOpcodes.InvalidSession:
              if (!packet.d) {
                this.#session = undefined;
                this.#sequence = null;
              }
              delay = 1000 + Math.random() * 4000;
              socket.close(4000, "Invalid session");
              break;
            case GatewayOpcodes.Dispatch:
              if (packet.t === GatewayDispatchEvents.Ready) {
                this.#session = {
                  id: packet.d.session_id,
                  url: packet.d.resume_gateway_url,
                };
                ready = true;
                clearTimeout(timeout);
                this.#resolveReady?.();
              } else if (packet.t === GatewayDispatchEvents.Resumed) {
                ready = true;
                clearTimeout(timeout);
                this.#resolveReady?.();
              } else if (packet.t === GatewayDispatchEvents.InteractionCreate) {
                void this.router
                  .handle(packet.d)
                  .catch((error: unknown) => this.#report(error));
              }
              if (this.options.onDispatch)
                void Promise.resolve()
                  .then(() => this.options.onDispatch?.(packet))
                  .catch((error: unknown) => this.#report(error));
          }
        } catch (error) {
          this.#report(error);
          socket.close(4000, "Invalid Gateway payload");
        }
      });
      socket.addEventListener("close", (event) => {
        clearTimeout(timeout);
        clearTimeout(timer);
        if (this.#socket === socket) this.#socket = undefined;
        resolve({ code: event.code, reason: event.reason, ready, delay });
      });
      socket.addEventListener("error", () => {
        socket.close(4000, "Gateway connection error");
      });
    });
  }

  #report(error: unknown): void {
    try {
      if (this.options.onError) this.options.onError(error);
      else console.error("Discord Gateway failed:", error);
    } catch {
      /* Preserve connection cleanup if a logger throws. */
    }
  }
}
