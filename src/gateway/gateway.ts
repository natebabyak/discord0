import {
  type APIGatewayBotInfo,
  GatewayDispatchEvents,
  type GatewayDispatchPayload,
} from "discord-api-types/v10";

import type { InteractionTransport } from "../interactions/router-types";
import { DiscordAPIError } from "../rest/discord-api-error";
import type { DiscordREST } from "../rest/types";
import { sleep } from "../utils/sleep";
import { GatewayConnection } from "./connection";
import { GatewayError } from "./gateway-error";
import { GatewayIdentifyQueue } from "./identify-queue";
import type {
  GatewayCloseResult,
  GatewayOptions,
  GatewaySessionState,
} from "./types";

/** Automatically manages Discord's recommended shards and their session limits. */
export class Gateway {
  readonly #controller = new AbortController();
  readonly #connections = new Set<GatewayConnection>();
  #shards: Promise<void>[] = [];
  #ready: PromiseWithResolvers<void> | undefined;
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
  }

  connect(): Promise<void> {
    if (this.#controller.signal.aborted)
      return Promise.reject(new GatewayError("This Gateway has been stopped"));
    if (this.#ready) return this.#ready.promise;
    this.#ready = Promise.withResolvers<void>();
    this.#loop = this.#run().catch(async (error: unknown) => {
      if (!this.#controller.signal.aborted) {
        this.#ready?.reject(error);
        this.#report(error);
        this.#controller.abort(error);
      }
      this.#close();
      await Promise.allSettled(this.#shards);
    });
    return this.#ready.promise;
  }

  async stop(): Promise<void> {
    this.#controller.abort(new GatewayError("Gateway stopped"));
    this.#ready?.reject(this.#controller.signal.reason);
    this.#close();
    await this.#loop;
  }

  #close(): void {
    for (const connection of this.#connections) connection.close(1000, "Shutdown");
  }

  async #info(): Promise<APIGatewayBotInfo> {
    const signal = this.#controller.signal;
    let attempt = 0;
    for (;;) {
      signal.throwIfAborted();
      const result = await this.rest.GET("/gateway/bot", { signal }).catch(
        async (error: unknown) => {
          if (
            signal.aborted ||
            (error instanceof DiscordAPIError &&
              (error.status === 401 || error.status === 403))
          )
            throw error;
          this.#report(error);
          await sleep(Math.min(30_000, 1000 * 2 ** Math.min(attempt++, 5)), signal);
          return undefined;
        },
      );
      if (!result) continue;
      const info = result.data;
      const limits = info?.session_start_limit;
      if (
        !info ||
        typeof info.url !== "string" ||
        !Number.isSafeInteger(info.shards) ||
        info.shards < 1 ||
        !limits ||
        !Number.isSafeInteger(limits.total) ||
        limits.total < 1 ||
        !Number.isSafeInteger(limits.remaining) ||
        limits.remaining < 0 ||
        limits.remaining > limits.total ||
        !Number.isFinite(limits.reset_after) ||
        limits.reset_after < 0 ||
        !Number.isSafeInteger(limits.max_concurrency) ||
        limits.max_concurrency < 1
      )
        throw new GatewayError(
          "Discord returned invalid Gateway shard or session limits",
        );
      if (new URL(info.url).protocol !== "wss:")
        throw new GatewayError("Discord Gateway URLs must use wss");
      return info;
    }
  }

  async #run(): Promise<void> {
    const info = await this.#info();
    this.#controller.signal.throwIfAborted();
    const identifies = new GatewayIdentifyQueue(
      info.session_start_limit,
      async () => (await this.#info()).session_start_limit,
      this.#controller.signal,
    );
    const ready = new Set<number>();
    this.#shards = Array.from({ length: info.shards }, (_, id) =>
      this.#runShard([id, info.shards], info.url, identifies, () => {
        ready.add(id);
        if (ready.size === info.shards) this.#ready?.resolve();
      }),
    );
    await Promise.all(this.#shards);
  }

  async #runShard(
    shard: [id: number, count: number],
    address: string,
    identifies: GatewayIdentifyQueue,
    onReady: () => void,
  ): Promise<void> {
    const signal = this.#controller.signal;
    const state: GatewaySessionState = { session: undefined, sequence: null };
    let attempt = 0;
    while (!signal.aborted) {
      let connection: GatewayConnection | undefined;
      let closed: Promise<GatewayCloseResult> | undefined;
      const open = async () => {
        signal.throwIfAborted();
        const identified = Promise.withResolvers<void>();
        connection = new GatewayConnection(
          state,
          this.token,
          this.options,
          signal,
          onReady,
          (packet) => this.#dispatch(packet),
          (error) => this.#report(error),
          shard,
          () => identified.resolve(),
        );
        this.#connections.add(connection);
        closed = connection.open(state.session?.url ?? address);
        await Promise.race([closed, identified.promise]);
      };
      let result: GatewayCloseResult;
      try {
        if (state.session && state.sequence !== null) await open();
        else await identifies.run(shard[0], open);
        result = await closed!;
      } finally {
        if (connection) this.#connections.delete(connection);
      }
      if (signal.aborted) break;
      if ([4004, 4010, 4011, 4012, 4013, 4014].includes(result.code))
        throw new GatewayError(
          `Discord closed shard ${shard[0]} (${result.code}): ${result.reason}`,
          result.code,
        );
      if ([1000, 1001, 4007, 4009].includes(result.code)) {
        state.session = undefined;
        state.sequence = null;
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
