import { Discord0Error } from "../../errors";
/** Sync or async; remote stores return Promises, in-memory stores stay sync. */
export type MaybeAsync<T> = T | Promise<T>;

/**
 * Per-bucket remaining request count and reset timestamp stored by a
 * {@link RateLimitStore}.
 *
 * @see [Cloudflare Workers adapter](https://discord0.babyak.dev/adapters/cloudflare/)
 */
export interface RateLimitBucket {
  /** Requests left in this bucket; `0` means wait until `resetAt`. */
  remaining: number;
  /** Epoch milliseconds when this bucket may accept requests again. */
  resetAt: number;
}

/**
 * Storage for Discord rate-limit state, so concurrent serverless isolates that
 * share one bot token also share their limits. Pass an instance to
 * `new Discord({ rateLimitStore })`. Each method may return its result or a
 * Promise of it.
 *
 * @example
 * ```ts
 * import { Discord, MemoryRateLimitStore } from "discord0";
 *
 * const app = new Discord({ rateLimitStore: new MemoryRateLimitStore() });
 * ```
 *
 * @see [Cloudflare Workers adapter](https://discord0.babyak.dev/adapters/cloudflare/)
 */
export interface RateLimitStore {
  /** The bucket hash Discord last reported for `route`, if any. */
  getRouteHash(route: string): MaybeAsync<string | undefined>;
  /** Records the bucket hash from Discord's `X-RateLimit-Bucket` header for `route`. */
  setRouteHash(route: string, hash: string): MaybeAsync<void>;

  /** The state of the bucket stored under `key`, if any. */
  getBucket(key: string): MaybeAsync<RateLimitBucket | undefined>;
  /** Stores a bucket's state under `key`. */
  setBucket(key: string, bucket: RateLimitBucket): MaybeAsync<void>;

  /** Epoch ms until which all bot routes must wait after a global 429, or 0. */
  getGlobalReset(): MaybeAsync<number>;
  /** Records a global 429 hold-off until `until`, in epoch milliseconds. */
  setGlobalReset(until: number): MaybeAsync<void>;

  /**
   * Reserve up to `count` slots in Discord's shared 50 requests/second window.
   * Records granted slots at `now`. When `granted` is 0, `retryAt` is when to
   * try again. `resetAt` is the current global 429 hold-off.
   */
  reserveGlobal(
    now: number,
    count: number,
  ): MaybeAsync<{ granted: number; retryAt: number; resetAt: number }>;
}

const GLOBAL_LIMIT = 50;
const GLOBAL_WINDOW_MS = 1000;

/**
 * In-process {@link RateLimitStore}, and the default for each app. Share one
 * instance across `Discord` apps in the same process to respect Discord's
 * global limit of 50 requests per second together. For serverless hosts with
 * many isolates, implement {@link RateLimitStore} with shared storage, such as
 * Redis or a Durable Object.
 *
 * @example
 * ```ts
 * import { Discord, MemoryRateLimitStore } from "discord0";
 *
 * const rateLimitStore = new MemoryRateLimitStore();
 * const app = new Discord({ rateLimitStore });
 * ```
 *
 * @see [Cloudflare Workers adapter](https://discord0.babyak.dev/adapters/cloudflare/)
 */
export class MemoryRateLimitStore implements RateLimitStore {
  readonly #routes = new Map<string, string>();
  readonly #buckets = new Map<string, RateLimitBucket>();
  readonly #globalRequests: number[] = [];
  #globalResetAt = 0;
  #tail: Promise<unknown> = Promise.resolve();
  #lastSweepAt = 0;

  #run<T>(fn: () => T | Promise<T>): Promise<T> {
    const result = this.#tail.then(fn, fn);
    this.#tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  #trim(now: number): void {
    while (
      this.#globalRequests.length &&
      this.#globalRequests[0]! <= now - GLOBAL_WINDOW_MS
    )
      this.#globalRequests.shift();
    if (now - this.#lastSweepAt >= 60_000) {
      for (const [key, bucket] of this.#buckets) {
        if (bucket.resetAt <= now) this.#buckets.delete(key);
      }
      this.#lastSweepAt = now;
    }
  }

  getRouteHash(route: string): string | undefined {
    return this.#routes.get(route);
  }

  setRouteHash(route: string, hash: string): Promise<void> {
    return this.#run(() => {
      this.#routes.set(route, hash);
    });
  }

  getBucket(key: string): RateLimitBucket | undefined {
    return this.#buckets.get(key);
  }

  setBucket(key: string, bucket: RateLimitBucket): Promise<void> {
    return this.#run(() => {
      const previous = this.#buckets.get(key);
      this.#buckets.set(key, {
        remaining: bucket.remaining,
        resetAt: Math.max(previous?.resetAt ?? 0, bucket.resetAt),
      });
    });
  }

  getGlobalReset(): number {
    return this.#globalResetAt;
  }

  setGlobalReset(until: number): Promise<void> {
    return this.#run(() => {
      this.#globalResetAt = Math.max(this.#globalResetAt, until);
    });
  }

  reserveGlobal(
    now: number,
    count: number,
  ): Promise<{ granted: number; retryAt: number; resetAt: number }> {
    return this.#run(() => {
      if (!Number.isInteger(count) || count < 1)
        throw new Discord0Error(
          "INVALID_REST_OPTION",
          `reserveGlobal count must be a positive integer, but got ${count}`,
        );
      this.#trim(now);
      if (this.#globalResetAt > now) {
        return {
          granted: 0,
          retryAt: this.#globalResetAt,
          resetAt: this.#globalResetAt,
        };
      }
      const available = Math.max(0, GLOBAL_LIMIT - this.#globalRequests.length);
      const granted = Math.min(count, available);
      if (granted === 0) {
        return {
          granted: 0,
          retryAt: (this.#globalRequests[0] ?? now) + GLOBAL_WINDOW_MS,
          resetAt: this.#globalResetAt,
        };
      }
      for (let i = 0; i < granted; i++) this.#globalRequests.push(now);
      return {
        granted,
        retryAt: now,
        resetAt: this.#globalResetAt,
      };
    });
  }
}
