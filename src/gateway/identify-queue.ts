import type { APIGatewaySessionStartLimit } from "discord-api-types/v10";

import { sleep } from "../utils/sleep";
import { GatewayError } from "./gateway-error";

/** All shards share Discord's session budget and five-second Identify buckets. */
export class GatewayIdentifyQueue {
  readonly #queues = new Map<number, Promise<void>>();
  readonly #next = new Map<number, number>();
  #budget = Promise.resolve();
  #remaining: number;
  #resetAt: number;
  #pending = 0;

  constructor(
    private readonly limits: APIGatewaySessionStartLimit,
    private readonly refresh: () => Promise<APIGatewaySessionStartLimit>,
    private readonly signal: AbortSignal,
  ) {
    this.#remaining = limits.remaining;
    this.#resetAt = Date.now() + limits.reset_after;
  }

  async run(shard: number, identify: () => Promise<void>): Promise<void> {
    const key = shard % this.limits.max_concurrency;
    const previous = this.#queues.get(key) ?? Promise.resolve();
    const current = Promise.withResolvers<void>();
    this.#queues.set(key, current.promise);
    await previous;
    let reserved = false;
    try {
      while ((this.#next.get(key) ?? 0) > Date.now())
        await sleep(this.#next.get(key)! - Date.now(), this.signal);
      await this.#reserve();
      reserved = true;
      this.signal.throwIfAborted();
      // Hold this bucket until Identify is actually sent, including the HELLO wait.
      await identify();
      this.#next.set(key, Date.now() + 5000);
    } finally {
      if (reserved) this.#pending--;
      current.resolve();
      if (this.#queues.get(key) === current.promise) this.#queues.delete(key);
    }
  }

  async #reserve(): Promise<void> {
    const previous = this.#budget;
    const current = Promise.withResolvers<void>();
    this.#budget = current.promise;
    await previous;
    try {
      this.signal.throwIfAborted();
      while (this.#remaining <= 0) {
        await sleep(Math.max(1, this.#resetAt - Date.now()), this.signal);
        const pending = this.#pending;
        const limits = await this.refresh();
        if (limits.max_concurrency !== this.limits.max_concurrency)
          throw new GatewayError(
            "Gateway Identify concurrency changed; restart the Gateway",
          );
        // An open handshake may still Identify after this metadata was fetched.
        this.#remaining = Math.max(0, limits.remaining - pending);
        this.#resetAt = Date.now() + limits.reset_after;
      }
      this.#remaining--;
      this.#pending++;
    } finally {
      current.resolve();
    }
  }
}
