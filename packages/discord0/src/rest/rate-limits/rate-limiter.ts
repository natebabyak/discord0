import { abortable } from "../../utils/abortable";
import { sleep } from "../../utils/sleep";
import { getRoute } from "./get-route";
import { retryAfter, seconds } from "./parse-retry-after";
import type { RateLimitOptions } from "./types";

interface Bucket {
  resetAt: number;
}

/** Per-client queues; bucket hashes are scoped to Discord's major resource IDs. */
export class RateLimiter {
  readonly #maxRetries: number;
  readonly #offset: number;
  readonly #queues = new Map<string, Promise<void>>();
  readonly #routes = new Map<string, string>();
  readonly #buckets = new Map<string, Bucket>();
  #globalResetAt = 0;
  #lastSweepAt = 0;

  constructor(options: RateLimitOptions = {}) {
    this.#maxRetries = options.maxRetries ?? 5;
    this.#offset = options.offsetMs ?? 50;
    if (
      !Number.isInteger(this.#maxRetries) ||
      this.#maxRetries < 0 ||
      !Number.isFinite(this.#offset) ||
      this.#offset < 0
    ) {
      throw new RangeError("Invalid rate limit options");
    }
  }

  async #exclusive<T>(key: string, run: () => Promise<T>): Promise<T> {
    const previous = this.#queues.get(key) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.#queues.set(key, current);
    await previous;
    try {
      return await run();
    } finally {
      release();
      if (this.#queues.get(key) === current) this.#queues.delete(key);
    }
  }

  async request(
    request: Request,
    transport: (request: Request) => Promise<Response>,
    global: boolean,
  ): Promise<Response> {
    const now = Date.now();
    if (now - this.#lastSweepAt >= 60_000) {
      for (const [key, bucket] of this.#buckets) {
        if (bucket.resetAt <= now) this.#buckets.delete(key);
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
              const until = Math.max(
                this.#buckets.get(key)?.resetAt ?? 0,
                global ? this.#globalResetAt : 0,
              );
              const delay = until - Date.now();
              if (delay <= 0) break;
              await sleep(delay, request.signal);
            }
            request.signal.throwIfAborted();
            const result = await transport(
              new Request(request, {
                body: request.clone().body,
                redirect: "error",
              }),
            );
            const hash = result.headers.get("X-RateLimit-Bucket");
            if (hash) this.#routes.set(route, hash);
            const actualKey = bucketKey();
            const reset =
              seconds(result.headers.get("X-RateLimit-Reset-After")) ??
              (() => {
                const epoch = seconds(result.headers.get("X-RateLimit-Reset"));
                return epoch === undefined
                  ? undefined
                  : Math.max(0, epoch - Date.now());
              })();
            if (
              result.headers.get("X-RateLimit-Remaining") === "0" &&
              reset !== undefined
            ) {
              this.#delayBucket(actualKey, Date.now() + reset + this.#offset);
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
              } else this.#delayBucket(actualKey, until);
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
    this.#buckets.set(key, {
      resetAt: Math.max(this.#buckets.get(key)?.resetAt ?? 0, until),
    });
  }
}
