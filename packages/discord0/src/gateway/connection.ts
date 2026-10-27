import {
  GatewayDispatchEvents,
  type GatewayDispatchPayload,
  GatewayOpcodes,
  type GatewaySendPayload,
} from "discord-api-types/v10";

import { decodeGatewayPayload } from "./decode-payload";
import { GatewayError } from "./gateway-error";
import { GatewayHeartbeat } from "./heartbeat";
import type {
  GatewayCloseResult,
  GatewayOptions,
  GatewaySessionState,
  GatewaySocket,
} from "./types";

/** Owns one WebSocket handshake, protocol exchange, and cleanup. */
export class GatewayConnection {
  #socket: GatewaySocket | undefined;

  constructor(
    private readonly state: GatewaySessionState,
    private readonly token: string,
    private readonly options: GatewayOptions,
    private readonly signal: AbortSignal,
    private readonly onReady: () => void,
    private readonly dispatch: (packet: GatewayDispatchPayload) => void,
    private readonly reportError: (error: unknown) => void,
    private readonly shard: [id: number, count: number],
    private readonly onIdentify: () => void,
  ) {}

  close(code: number, reason: string): void {
    this.#socket?.close(code, reason);
  }

  open(address: string): Promise<GatewayCloseResult> {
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
      let ready = false;
      let delay: number | undefined;
      let hello = false;
      const sent: number[] = [];
      const timeout = setTimeout(
        () => socket.close(4000, "Gateway handshake timed out"),
        15_000,
      );
      const send = (payload: GatewaySendPayload) => {
        if (socket.readyState !== 1) return;
        const now = Date.now();
        while (sent.length && sent[0]! <= now - 60_000) sent.shift();
        if (sent.length >= 120) {
          socket.close(4000, "Gateway send rate limit reached");
          return;
        }
        sent.push(now);
        socket.send(JSON.stringify(payload));
      };
      const heartbeat = new GatewayHeartbeat(
        send,
        () => this.state.sequence,
        () => socket.close(4000, "Heartbeat ACK timed out"),
      );

      socket.addEventListener("message", (event) => {
        if (this.#socket !== socket || this.signal.aborted) return;
        try {
          const packet = decodeGatewayPayload(event.data);
          if (!packet) return;
          if (packet.op === GatewayOpcodes.Dispatch)
            this.state.sequence = packet.s;
          switch (packet.op) {
            case GatewayOpcodes.Hello: {
              if (hello) break;
              hello = true;
              heartbeat.start(packet.d.heartbeat_interval);
              if (this.state.session && this.state.sequence !== null) {
                send({
                  op: GatewayOpcodes.Resume,
                  d: {
                    token: this.token,
                    session_id: this.state.session.id,
                    seq: this.state.sequence,
                  },
                });
              } else {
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
                    shard: this.shard,
                  },
                });
                this.onIdentify();
              }
              break;
            }
            case GatewayOpcodes.Heartbeat:
              heartbeat.request();
              break;
            case GatewayOpcodes.HeartbeatAck:
              heartbeat.acknowledge();
              break;
            case GatewayOpcodes.Reconnect:
              delay = 0;
              socket.close(4000, "Discord requested reconnect");
              break;
            case GatewayOpcodes.InvalidSession:
              if (!packet.d) {
                this.state.session = undefined;
                this.state.sequence = null;
              }
              delay = 1000 + Math.random() * 4000;
              socket.close(4000, "Invalid session");
              break;
            case GatewayOpcodes.Dispatch:
              if (packet.t === GatewayDispatchEvents.Ready) {
                this.state.session = {
                  id: packet.d.session_id,
                  url: packet.d.resume_gateway_url,
                };
                ready = true;
                clearTimeout(timeout);
                this.onReady();
              } else if (packet.t === GatewayDispatchEvents.Resumed) {
                ready = true;
                clearTimeout(timeout);
                this.onReady();
              }
              this.dispatch(packet);
          }
        } catch (error) {
          this.reportError(error);
          socket.close(4000, "Invalid Gateway payload");
        }
      });
      socket.addEventListener("close", (event) => {
        clearTimeout(timeout);
        heartbeat.stop();
        if (this.#socket === socket) this.#socket = undefined;
        resolve({ code: event.code, reason: event.reason, ready, delay });
      });
      socket.addEventListener("error", () => {
        socket.close(4000, "Gateway connection error");
      });
    });
  }
}
