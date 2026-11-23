import { Discord0Error } from "../../errors";
import { abortable } from "../../utils/abortable";
import { sleep } from "../../utils/sleep";
import { getRoute } from "./get-route";
import { retryAfter, seconds } from "./parse-retry-after";
import { MemoryRateLimitStore, type RateLimitStore } from "./store";
import type { RateLimitOptions } from "./types";

/** Per-client queues; bucket hashes are scoped to Discord's major resource IDs. */
export class RateLimiter {
  readonly #maxRetries: number;
  readonly #offset: number;
  readonly #store: RateLimitStore;
  readonly #queues = new Map<string, Promise<void>>();
  readonly #routes = new Map<string, string>();
  readonly #buckets = new Map<string, number>();
  #globalResetAt = 0;
  #lastSweepAt = 0;

  constructor(options: RateLimitOptions = {}) {
    this.#maxRetries = options.maxRetries ?? 5;
    this.#offset = options.offsetMs ?? 50;
    this.#store = options.store ?? new MemoryRateLimitStore();
    if (
      !Number.isInteger(this.#maxRetries) ||
      this.#maxRetries < 0 ||
      !Number.isFinite(this.#offset) ||
      this.#offset < 0
    ) {
      throw new Discord0Error(
        "INVALID_REST_OPTION",
        `Invalid rate limit options: maxRetries must be a non-negative integer (got ${this.#maxRetries}) and offsetMs a non-negative number (got ${this.#offset})`,
      );
    }
  }

  async #exclusive<T>(key: string, run: () => Promise<T>): Promise<T> {
    const previous = this.#queues.get(key) ?? Promise.resolve();
    const current = Promise.withResolvers<void>();
    this.#queues.set(key, current.promise);
    await previous;
    try {
      return await run();
    } finally {
      current.resolve();
      if (this.#queues.get(key) === current.promise) this.#queues.delete(key);
    }
  }

  async request(
    request: Request,
    transport: (request: Request) => Promise<Response>,
    global: boolean,
  ): Promise<Response> {
    const now = Date.now();
    if (now - this.#lastSweepAt >= 60_000) {
      for (const [key, resetAt] of this.#buckets) {
        if (resetAt <= now) this.#buckets.delete(key);
      }
      this.#lastSweepAt = now;
    }
    const { route, major } = getRoute(request);
    const routeKey = `${route}:${major}`;
    const bucketKey = () => `${this.#routes.get(route) ?? route}:${major}`;

    return abortable(
      this.#exclusive(`route:${routeKey}`, async () => {
        let retries = 0;
        for (;;) {
          request.signal.throwIfAborted();
          const key = bucketKey();
          const response = await this.#exclusive(`bucket:${key}`, async () => {
            if (key !== bucketKey()) return undefined;
            for (;;) {
              const now = Date.now();
              // Local state already says wait: sleep without a store round trip.
              const until = Math.max(
                this.#buckets.get(key) ?? 0,
                global ? this.#globalResetAt : 0,
              );
              const delay = until - now;
              if (delay > 0) {
                await sleep(delay, request.signal);
                continue;
              }
              if (!global) break;
              // One global queue per client so parallel buckets cannot race the
              // shared store; skip the store when local state already says wait.
              const retryAt = await this.#exclusive("global", async () => {
                const reserved = await this.#store.reserveGlobal(Date.now(), 1);
                this.#globalResetAt = Math.max(
                  this.#globalResetAt,
                  reserved.resetAt,
                );
                if (reserved.granted === 0)
                  return Math.max(reserved.retryAt, this.#globalResetAt);
                return 0;
              });
              if (retryAt > Date.now()) {
                await sleep(
                  retryAt - Date.now() + this.#offset,
                  request.signal,
                );
                continue;
              }
              break;
            }
            request.signal.throwIfAborted();
            const result = await transport(
              new Request(request, {
                method: request.method,
                body: request.clone().body,
                redirect: "error",
              }),
            );
            const hash = result.headers.get("X-RateLimit-Bucket");
            if (hash) {
              this.#routes.set(route, hash);
              await this.#store.setRouteHash(route, hash);
            }
            const actualKey = bucketKey();
            const reset =
              seconds(result.headers.get("X-RateLimit-Reset-After")) ??
              (() => {
                const epoch = seconds(result.headers.get("X-RateLimit-Reset"));
                return epoch === undefined
                  ? undefined
                  : Math.max(0, epoch - Date.now());
              })();
            const remainingHeader = result.headers.get("X-RateLimit-Remaining");
            if (remainingHeader !== null) {
              const remaining = Number(remainingHeader);
              if (Number.isFinite(remaining) && remaining >= 0) {
                const resetAt =
                  remaining === 0 && reset !== undefined
                    ? Date.now() + reset + this.#offset
                    : (this.#buckets.get(actualKey) ?? 0);
                if (remaining === 0 && reset !== undefined)
                  this.#delayBucket(actualKey, resetAt);
                await this.#store.setBucket(actualKey, {
                  remaining,
                  resetAt,
                });
              }
            }
            if (result.status === 429) {
              let body: unknown;
              try {
                body = await result.clone().json();
              } catch {
                body = undefined;
              }
              const error =
                typeof body === "object" && body !== null ? body : {};
              const retry =
                "retry_after" in error &&
                typeof error.retry_after === "number" &&
                Number.isFinite(error.retry_after) &&
                error.retry_after >= 0
                  ? error.retry_after * 1000
                  : undefined;
              const delay = Math.max(
                retry ?? 0,
                retryAfter(result.headers.get("Retry-After")) ?? 0,
                reset ?? 0,
                1,
              );
              const until = Date.now() + delay + this.#offset;
              if (
                global &&
                (("global" in error && error.global === true) ||
                  result.headers.get("X-RateLimit-Global") === "true")
              ) {
                this.#globalResetAt = Math.max(this.#globalResetAt, until);
                await this.#store.setGlobalReset(until);
              } else {
                this.#delayBucket(actualKey, until);
                await this.#store.setBucket(actualKey, {
                  remaining: 0,
                  resetAt: until,
                });
              }
            }
            return result;
          });
          if (!response) continue;
          if (response.status !== 429 || retries++ >= this.#maxRetries)
            return response;
          await response.body?.cancel();
        }
      }),
      request.signal,
    );
  }

  #delayBucket(key: string, until: number): void {
    this.#buckets.set(key, Math.max(this.#buckets.get(key) ?? 0, until));
  }
}
