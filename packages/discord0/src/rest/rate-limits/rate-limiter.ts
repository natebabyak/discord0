import { Discord0Error, logError } from "../../errors";
import { abortable } from "../../utils/abortable";
import { sleep } from "../../utils/sleep";
import { getRoute } from "./get-route";
import { retryAfter, seconds } from "./parse-retry-after";
import {
  MemoryRateLimitStore,
  type RateLimitObservation,
  type RateLimitStore,
} from "./store";
import type { RateLimitOptions } from "./types";

/** Starts requests only after the store atomically reserves their quota. */
export class RateLimiter {
  readonly #maxRetries: number;
  readonly #offset: number;
  readonly #store: RateLimitStore;
  readonly #holds = new Map<string, number>();
  #globalResetAt = 0;
  #lastSweepAt = 0;
  #reportedStoreError = false;

  constructor(options: RateLimitOptions = {}) {
    this.#maxRetries = options.maxRetries ?? 5;
    this.#offset = options.offsetMs ?? 50;
    this.#store = options.store ?? new MemoryRateLimitStore();
    if (
      !Number.isInteger(this.#maxRetries) ||
      this.#maxRetries < 0 ||
      !Number.isFinite(this.#offset) ||
      this.#offset < 0
    )
      throw new Discord0Error(
        "INVALID_REST_OPTION",
        `Invalid rate limit options: maxRetries must be a non-negative integer (got ${this.#maxRetries}) and offsetMs a non-negative number (got ${this.#offset})`,
      );
  }

  request(
    request: Request,
    pathname: string,
    transport: (request: Request) => Promise<Response>,
    global: boolean,
  ): Promise<Response> {
    return abortable(
      this.#send(request, pathname, transport, global),
      request.signal,
    );
  }

  async #send(
    request: Request,
    pathname: string,
    transport: (request: Request) => Promise<Response>,
    global: boolean,
  ): Promise<Response> {
    const target = { ...(await getRoute(request.method, pathname)), global };
    const key = JSON.stringify([target.route, target.major]);
    const { signal } = request;
    let outgoing: Request | undefined;
    for (let retries = 0; ;) {
      signal.throwIfAborted();
      const now = Date.now();
      if (now - this.#lastSweepAt >= 60_000) {
        for (const [key, until] of this.#holds)
          if (until <= now) this.#holds.delete(key);
        this.#lastSweepAt = now;
      }
      const until = Math.max(
        this.#holds.get(key) ?? 0,
        global ? this.#globalResetAt : 0,
      );
      if (until > now) {
        await sleep(until - now, signal);
        continue;
      }

      if (!outgoing) {
        const init = {
          body: request.clone().body,
          redirect: "error",
          duplex: "half",
        } satisfies RequestInit & { duplex: "half" };
        outgoing = new Request(request, init);
      }
      const attempt = { ...target, id: crypto.randomUUID(), now: Date.now() };
      const reservation = this.#store.reserve(attempt);
      const grant = "kind" in reservation ? reservation : await reservation;
      if (grant.kind === "wait") {
        await sleep(Math.max(1, grant.retryAt - Date.now()), signal);
        continue;
      }

      let response: Response;
      let observed: RateLimitObservation = { now };
      try {
        signal.throwIfAborted();
        response = await transport(outgoing);
        outgoing = undefined;
        observed = await this.#observe(response, global);
        const hold =
          observed.bucketRetryAt ??
          (observed.bucket?.remaining === 0 ? observed.bucket.resetAt : 0);
        if (hold > 0)
          this.#holds.set(key, Math.max(hold, this.#holds.get(key) ?? 0));
        if (observed.globalRetryAt !== undefined)
          this.#globalResetAt = Math.max(
            this.#globalResetAt,
            observed.globalRetryAt,
          );
      } finally {
        try {
          await this.#store.observe(attempt, grant, observed);
          this.#reportedStoreError = false;
        } catch {
          if (!this.#reportedStoreError) {
            this.#reportedStoreError = true;
            logError(
              "RATE_LIMIT_STORE_FAILED",
              "Could not record Discord's rate-limit state",
            );
          }
        }
      }
      if (response.status !== 429 || retries++ >= this.#maxRetries)
        return response;
      await response.body?.cancel();
    }
  }

  async #observe(
    response: Response,
    global: boolean,
  ): Promise<RateLimitObservation> {
    const now = Date.now();
    const { headers } = response;
    const hash = headers.get("X-RateLimit-Bucket") ?? undefined;
    const epoch = seconds(headers.get("X-RateLimit-Reset"));
    const reset =
      seconds(headers.get("X-RateLimit-Reset-After")) ??
      (epoch === undefined ? undefined : Math.max(0, epoch - now));
    const remainingHeader = headers.get("X-RateLimit-Remaining");
    const remaining = remainingHeader === null ? NaN : Number(remainingHeader);
    const observation: RateLimitObservation = { now, hash };
    if (reset !== undefined && Number.isInteger(remaining) && remaining >= 0)
      observation.bucket = { remaining, resetAt: now + reset + this.#offset };
    if (response.status !== 429) return observation;

    let body: unknown;
    try {
      body = await response.clone().json();
    } catch {
      // A 429 without JSON still carries a retry delay in its headers.
    }
    const error = typeof body === "object" && body !== null ? body : {};
    const retry =
      "retry_after" in error &&
      typeof error.retry_after === "number" &&
      Number.isFinite(error.retry_after) &&
      error.retry_after >= 0
        ? error.retry_after * 1000
        : 0;
    const delay = Math.max(
      retry,
      retryAfter(headers.get("Retry-After")) ?? 0,
      reset ?? 0,
      1,
    );
    const retryAt = now + delay + this.#offset;
    if (
      global &&
      (("global" in error && error.global === true) ||
        headers.get("X-RateLimit-Global") === "true" ||
        headers.get("X-RateLimit-Scope") === "global")
    )
      observation.globalRetryAt = retryAt;
    else observation.bucketRetryAt = retryAt;
    return observation;
  }
}
