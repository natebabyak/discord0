/** A normalized Discord route and its major resource. */
export interface RateLimitTarget {
  route: string;
  major: string;
  /** Whether the request counts toward the bot's global limit. */
  global: boolean;
}

export interface RateLimitAttempt extends RateLimitTarget {
  /** A unique ID for this attempt, including retries. */
  id: string;
  now: number;
}

export type RateLimitGrant = {
  kind: "granted";
  /** The store's bucket key and the generation this request reserved. */
  key: string;
  generation: string;
};

export type RateLimitReservation =
  | RateLimitGrant
  | { kind: "wait"; retryAt: number };

/** Per-bucket quota observed on a Discord response. */
export interface RateLimitBucket {
  remaining: number;
  /** Epoch milliseconds when Discord's window resets, including the margin. */
  resetAt: number;
}

export interface RateLimitObservation {
  now: number;
  hash?: string;
  bucket?: RateLimitBucket;
  /** A bucket 429 always applies a hold, even without quota headers. */
  bucketRetryAt?: number;
  globalRetryAt?: number;
}

/**
 * Atomic rate-limit operations for one bot token. Share a store between apps
 * or isolates that use the same token.
 *
 * @see [Cloudflare Workers adapter](https://discord0.babyak.dev/adapters/cloudflare/)
 */
export interface RateLimitStore {
  /** Resolve the route hash and reserve a bucket slot and any global slot together. */
  reserve(
    attempt: RateLimitAttempt,
  ): RateLimitReservation | Promise<RateLimitReservation>;
  /** Release a discovery probe and merge response headers. Quota can only decrease within a known window. */
  observe(
    attempt: RateLimitAttempt,
    grant: RateLimitGrant,
    observation: RateLimitObservation,
  ): void | Promise<void>;
}

const GLOBAL_LIMIT = 50;
const GLOBAL_WINDOW_MS = 1_000;
const PROBE_LEASE_MS = 15_000;
const PROBE_RETRY_MS = 25;

type BucketState = { generation: string; resetAt: number } & (
  | { kind: "probe" }
  | { kind: "window"; remaining: number }
);

function bucketKey(target: RateLimitTarget, hash?: string): string {
  return JSON.stringify([
    hash === undefined ? "route" : "bucket",
    hash ?? target.route,
    target.major,
  ]);
}

/**
 * In-process rate-limit state, and the default for each app. Share one
 * instance across clients in the same process, or implement a remote store
 * when the clients run in separate isolates.
 */
export class MemoryRateLimitStore implements RateLimitStore {
  readonly #routes = new Map<string, string>();
  readonly #buckets = new Map<string, BucketState>();
  readonly #globalRequests: number[] = [];
  #globalResetAt = 0;
  #lastSweepAt = 0;

  reserve(attempt: RateLimitAttempt): RateLimitReservation {
    const { now, global } = attempt;
    this.#sweep(now);
    const key = bucketKey(attempt, this.#routes.get(attempt.route));
    const bucket = this.#buckets.get(key);
    const active = bucket && bucket.resetAt > now ? bucket : undefined;
    if (active?.kind === "probe")
      return {
        kind: "wait",
        retryAt: Math.min(active.resetAt, now + PROBE_RETRY_MS),
      };
    if (active?.kind === "window" && active.remaining === 0)
      return { kind: "wait", retryAt: active.resetAt };
    if (global) {
      const oldest = this.#globalRequests[0];
      const retryAt = Math.max(
        this.#globalResetAt,
        this.#globalRequests.length >= GLOBAL_LIMIT && oldest !== undefined
          ? oldest + GLOBAL_WINDOW_MS
          : 0,
      );
      if (retryAt > now) return { kind: "wait", retryAt };
      this.#globalRequests.push(now);
    }
    if (active) {
      active.remaining--;
      return { kind: "granted", key, generation: active.generation };
    }
    this.#buckets.set(key, {
      kind: "probe",
      generation: attempt.id,
      resetAt: now + PROBE_LEASE_MS,
    });
    return { kind: "granted", key, generation: attempt.id };
  }

  observe(
    attempt: RateLimitAttempt,
    grant: RateLimitGrant,
    observation: RateLimitObservation,
  ): void {
    const { now, hash, bucket, bucketRetryAt, globalRetryAt } = observation;
    if (globalRetryAt !== undefined)
      this.#globalResetAt = Math.max(this.#globalResetAt, globalRetryAt);

    const reserved = this.#buckets.get(grant.key);
    const ownsProbe =
      reserved?.kind === "probe" && reserved.generation === grant.generation;
    if (ownsProbe) this.#buckets.delete(grant.key);

    const previousHash = this.#routes.get(attempt.route);
    const currentKey = bucketKey(attempt, previousHash);
    if (
      hash !== undefined &&
      hash !== previousHash &&
      (previousHash === undefined || grant.key === currentKey)
    )
      this.#routes.set(attempt.route, hash);

    const key = hash === undefined ? grant.key : bucketKey(attempt, hash);
    const previous = this.#buckets.get(key);
    const active = previous && previous.resetAt > now ? previous : undefined;
    if (bucketRetryAt !== undefined) {
      this.#buckets.set(key, {
        kind: "window",
        generation: active?.generation ?? grant.generation,
        remaining: 0,
        resetAt: Math.max(
          bucketRetryAt,
          active?.kind === "window" ? active.resetAt : 0,
        ),
      });
    } else if (bucket && bucket.resetAt > now) {
      if (
        active?.kind === "window" &&
        (active.generation === grant.generation || ownsProbe)
      ) {
        active.remaining = Math.min(active.remaining, bucket.remaining);
        active.resetAt = Math.max(active.resetAt, bucket.resetAt);
      } else if (!active && ownsProbe)
        this.#buckets.set(key, {
          kind: "window",
          generation: grant.generation,
          ...bucket,
        });
    }
  }

  #sweep(now: number): void {
    while (
      this.#globalRequests.length &&
      this.#globalRequests[0]! <= now - GLOBAL_WINDOW_MS
    )
      this.#globalRequests.shift();
    if (now - this.#lastSweepAt >= 60_000) {
      for (const [key, bucket] of this.#buckets)
        if (bucket.resetAt <= now) this.#buckets.delete(key);
      this.#lastSweepAt = now;
    }
  }
}
