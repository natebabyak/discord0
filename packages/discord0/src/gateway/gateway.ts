import {
  GatewayDispatchEvents,
  type GatewayDispatchPayload,
} from "discord-api-types/v10";

import type { InteractionTransport } from "../interactions/router-types";
import { DiscordAPIError } from "../rest/discord-api-error";
import type { DiscordREST } from "../rest/types";
import { sleep } from "../utils/sleep";
import { GatewayConnection } from "./connection";
import { GatewayError } from "./gateway-error";
import type {
  GatewayCloseResult,
  GatewayOptions,
  GatewaySessionState,
} from "./types";

/** One Gateway connection, with heartbeat ACKs, reconnects, and resumable sessions. */
export class Gateway {
  readonly #controller = new AbortController();
  #connection: GatewayConnection | undefined;
  readonly #state: GatewaySessionState = {
    session: undefined,
    sequence: null,
    nextIdentifyAt: 0,
  };
  #ready: Promise<void> | undefined;
  #resolveReady: (() => void) | undefined;
  #rejectReady: ((error: unknown) => void) | undefined;
  #loop: Promise<void> | undefined;

  constructor(
    readonly rest: DiscordREST,
    readonly router: InteractionTransport,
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
    this.#connection?.close(1000, "Shutdown");
    await this.#loop;
  }

  async #run(): Promise<void> {
    const signal = this.#controller.signal;
    let attempt = 0;
    while (!signal.aborted) {
      let url = this.#state.session?.url;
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
            await sleep(
              Math.min(30_000, 1000 * 2 ** Math.min(attempt++, 5)),
              signal,
            );
            return undefined;
          });
        if (!result) continue;
        if (!result.data)
          throw new GatewayError("Discord did not return a Gateway URL");
        if (result.data.session_start_limit.remaining <= 0) {
          await sleep(
            Math.max(1000, result.data.session_start_limit.reset_after),
            signal,
          );
          continue;
        }
        url = result.data.url;
        await sleep(
          Math.max(0, this.#state.nextIdentifyAt - Date.now()),
          signal,
        );
      }
      signal.throwIfAborted();
      const connection = new GatewayConnection(
        this.#state,
        this.token,
        this.options,
        signal,
        () => {
          this.#resolveReady?.();
        },
        (packet) => this.#dispatch(packet),
        (error) => this.#report(error),
      );
      this.#connection = connection;
      let result: GatewayCloseResult;
      try {
        result = await connection.open(url);
      } finally {
        if (this.#connection === connection) this.#connection = undefined;
      }
      if (signal.aborted) break;
      if ([4004, 4010, 4011, 4012, 4013, 4014].includes(result.code)) {
        throw new GatewayError(
          `Discord closed the Gateway (${result.code}): ${result.reason}`,
          result.code,
        );
      }
      if ([1000, 1001, 4007, 4009].includes(result.code)) {
        this.#state.session = undefined;
        this.#state.sequence = null;
      }
      attempt = result.ready ? 0 : attempt + 1;
      await sleep(
        result.delay ??
          Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5)) +
            Math.random() * 1000,
        signal,
      );
    }
  }
  #dispatch(packet: GatewayDispatchPayload): void {
    if (packet.t === GatewayDispatchEvents.InteractionCreate) {
      void this.router
        .handle(packet.d)
        .catch((error: unknown) => this.#report(error));
    }
    if (this.options.onDispatch)
      void Promise.resolve()
        .then(() => this.options.onDispatch?.(packet))
        .catch((error: unknown) => this.#report(error));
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
