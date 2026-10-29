import { GatewayOpcodes, type GatewaySendPayload } from "discord-api-types/v10";

import { GatewayError } from "./gateway-error";

/** Owns the heartbeat timer and acknowledgement state for one connection. */
export class GatewayHeartbeat {
  #timer: ReturnType<typeof setTimeout> | undefined;
  #acknowledged = true;
  #stopped = true;

  constructor(
    private readonly send: (payload: GatewaySendPayload) => void,
    private readonly sequence: () => number | null,
    private readonly onTimeout: () => void,
  ) {}

  start(interval: number): void {
    if (!Number.isFinite(interval) || interval <= 0)
      throw new GatewayError("Invalid heartbeat interval");
    this.#stopped = false;
    const tick = () => {
      if (!this.#acknowledged) {
        this.onTimeout();
        return;
      }
      this.request();
      if (!this.#stopped) this.#timer = setTimeout(tick, interval);
    };
    this.#timer = setTimeout(tick, Math.random() * interval);
  }

  request(): void {
    this.#acknowledged = false;
    this.send({ op: GatewayOpcodes.Heartbeat, d: this.sequence() });
  }

  acknowledge(): void {
    this.#acknowledged = true;
  }
  stop(): void {
    this.#stopped = true;
    clearTimeout(this.#timer);
  }
}
