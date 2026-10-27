import type { GatewayDispatchPayload } from "discord-api-types/v10";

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

export interface GatewaySessionState {
  session: { id: string; url: string } | undefined;
  sequence: number | null;
  nextIdentifyAt: number;
}

export interface GatewayCloseResult {
  code: number;
  reason: string;
  ready: boolean;
  delay?: number;
}
