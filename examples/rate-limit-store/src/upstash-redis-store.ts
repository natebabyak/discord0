import type { RateLimitBucket, RateLimitStore } from "discord0";

const GLOBAL_LIMIT = 50;
const GLOBAL_WINDOW_MS = 1000;

/**
 * Atomically trim the window, count usage, and add up to `count` members.
 * Returns {granted, retryAt} as a Redis multi-bulk.
 */
const RESERVE_SCRIPT = `
redis.call('ZREMRANGEBYSCORE', KEYS[1], 0, tonumber(ARGV[1]) - tonumber(ARGV[2]))
local used = redis.call('ZCARD', KEYS[1])
local limit = tonumber(ARGV[3])
local count = tonumber(ARGV[4])
local now = tonumber(ARGV[1])
local available = limit - used
if available <= 0 then
  local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
  local retryAt = now + tonumber(ARGV[2])
  if oldest[2] then retryAt = tonumber(oldest[2]) + tonumber(ARGV[2]) end
  return {0, retryAt}
end
local granted = count
if granted > available then granted = available end
for i = 1, granted do
  redis.call('ZADD', KEYS[1], now, now .. ':' .. i .. ':' .. ARGV[5] .. ':' .. i)
end
redis.call('PEXPIRE', KEYS[1], tonumber(ARGV[2]) * 2)
return {granted, now}
`;

type RedisResult = string | number | null | RedisResult[];

/**
 * A {@link RateLimitStore} backed by [Upstash Redis](https://upstash.com) over
 * its REST API. No Redis client dependency — only `fetch`.
 *
 * Pass the same store (or the same `prefix`) to every isolate that shares a
 * bot token. The rate limiter skips the store when local state already
 * requires waiting, so waiting requests do not stampede Redis.
 *
 * ```ts
 * import { Discord } from "discord0";
 * import { upstashRateLimitStore } from "./upstash-redis-store";
 *
 * const app = new Discord({
 *   rateLimitStore: upstashRateLimitStore({
 *     url: process.env.UPSTASH_REDIS_REST_URL!,
 *     token: process.env.UPSTASH_REDIS_REST_TOKEN!,
 *   }),
 * });
 * ```
 */
export function upstashRateLimitStore(options: {
  url: string;
  token: string;
  /** Key prefix so several bots can share one Redis database. */
  prefix?: string;
}): RateLimitStore {
  const prefix = options.prefix ?? "discord0:rl:";
  const headers = {
    Authorization: `Bearer ${options.token}`,
    "Content-Type": "application/json",
  };

  async function redis<T extends RedisResult>(
    ...command: (string | number)[]
  ): Promise<T> {
    const response = await fetch(options.url, {
      method: "POST",
      headers,
      body: JSON.stringify(command),
    });
    if (!response.ok)
      throw new Error(
        `Upstash Redis ${response.status}: ${await response.text()}`,
      );
    const body = (await response.json()) as { result: T };
    return body.result;
  }

  const routeKey = (route: string) => `${prefix}route:${route}`;
  const bucketKey = (key: string) => `${prefix}bucket:${key}`;
  const globalResetKey = `${prefix}global:reset`;
  const globalRequestsKey = `${prefix}global:requests`;

  return {
    async getRouteHash(route) {
      const value = await redis<string | null>("GET", routeKey(route));
      return value ?? undefined;
    },

    async setRouteHash(route, hash) {
      await redis("SET", routeKey(route), hash);
    },

    async getBucket(key) {
      const raw = await redis<string | null>("GET", bucketKey(key));
      if (!raw) return undefined;
      return JSON.parse(raw) as RateLimitBucket;
    },

    async setBucket(key, bucket) {
      const raw = await redis<string | null>("GET", bucketKey(key));
      const previous = raw
        ? (JSON.parse(raw) as RateLimitBucket)
        : undefined;
      const next: RateLimitBucket = {
        remaining: bucket.remaining,
        resetAt: Math.max(previous?.resetAt ?? 0, bucket.resetAt),
      };
      const ttl = Math.max(1, next.resetAt - Date.now());
      await redis(
        "SET",
        bucketKey(key),
        JSON.stringify(next),
        "PX",
        String(Math.max(ttl, GLOBAL_WINDOW_MS)),
      );
    },

    async getGlobalReset() {
      const value = await redis<string | null>("GET", globalResetKey);
      return value ? Number(value) : 0;
    },

    async setGlobalReset(until) {
      const value = await redis<string | null>("GET", globalResetKey);
      const previous = value ? Number(value) : 0;
      const next = Math.max(previous, until);
      const ttl = Math.max(1, next - Date.now());
      await redis("SET", globalResetKey, String(next), "PX", String(ttl));
    },

    async reserveGlobal(now, count) {
      if (!Number.isInteger(count) || count < 1)
        throw new RangeError("reserveGlobal count must be a positive integer");

      const resetRaw = await redis<string | null>("GET", globalResetKey);
      const resetAt = resetRaw ? Number(resetRaw) : 0;
      if (resetAt > now) return { granted: 0, retryAt: resetAt, resetAt };

      const result = await redis<RedisResult[]>(
        "EVAL",
        RESERVE_SCRIPT,
        1,
        globalRequestsKey,
        now,
        GLOBAL_WINDOW_MS,
        GLOBAL_LIMIT,
        count,
        Math.random().toString(36).slice(2),
      );
      const granted = Number(result[0]);
      const retryAt = Number(result[1]);
      return { granted, retryAt, resetAt };
    },
  };
}
