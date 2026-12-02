import type { RateLimitReservation, RateLimitStore } from "discord0";

// One atomic evaluation per operation. Each key shares the per-bot hash tag.
const SCRIPT = `
local routes, buckets, expiry, requests, globalReset = unpack(KEYS)
local attempt = cjson.decode(ARGV[2])
local now = attempt.now

local function keyFor(hash)
  return cjson.encode(hash and {'bucket', hash, attempt.major} or {'route', attempt.route, attempt.major})
end

local function get(key)
  local json = redis.call('HGET', buckets, key)
  if json then return cjson.decode(json) end
end

local function put(key, state)
  redis.call('HSET', buckets, key, cjson.encode(state))
  redis.call('ZADD', expiry, state.resetAt, key)
end

local function remove(key)
  redis.call('HDEL', buckets, key)
  redis.call('ZREM', expiry, key)
end

local previousHash = redis.call('HGET', routes, attempt.route)
local currentKey = keyFor(previousHash)
if ARGV[1] == 'reserve' then
  local expired = redis.call('ZRANGEBYSCORE', expiry, '-inf', now, 'LIMIT', 0, 64)
  for _, key in ipairs(expired) do remove(key) end

  local active = get(currentKey)
  if active and active.resetAt <= now then active = nil end
  if active and active.kind == 'probe' then
    return cjson.encode({kind = 'wait', retryAt = math.min(active.resetAt, now + 25)})
  end
  if active and active.remaining == 0 then
    return cjson.encode({kind = 'wait', retryAt = active.resetAt})
  end

  if attempt.global then
    local retryAt = tonumber(redis.call('GET', globalReset) or '0')
    redis.call('ZREMRANGEBYSCORE', requests, '-inf', now - 1000)
    if redis.call('ZCARD', requests) >= 50 then
      local oldest = redis.call('ZRANGE', requests, 0, 0, 'WITHSCORES')
      retryAt = math.max(retryAt, tonumber(oldest[2]) + 1000)
    end
    if retryAt > now then
      return cjson.encode({kind = 'wait', retryAt = retryAt})
    end
    redis.call('ZADD', requests, now, attempt.id)
    redis.call('PEXPIRE', requests, 2000)
  end
  if active then
    active.remaining = active.remaining - 1
  else
    active = {kind = 'probe', generation = attempt.id, resetAt = now + 15000}
  end
  put(currentKey, active)
  return cjson.encode({kind = 'granted', key = currentKey, generation = active.generation})
end

local grant = cjson.decode(ARGV[3])
local observation = cjson.decode(ARGV[4])
now = observation.now

if observation.globalRetryAt then
  local previous = tonumber(redis.call('GET', globalReset) or '0')
  local retryAt = math.max(previous, observation.globalRetryAt)
  redis.call('SET', globalReset, retryAt, 'PX', math.max(1, math.ceil(retryAt - now)))
end

local reserved = get(grant.key)
local ownsProbe = reserved and reserved.kind == 'probe' and reserved.generation == grant.generation
if ownsProbe then remove(grant.key) end

local hash = observation.hash
if hash and hash ~= previousHash and (not previousHash or grant.key == currentKey) then
  redis.call('HSET', routes, attempt.route, hash)
end
local key = hash and keyFor(hash) or grant.key
local active = get(key)
if active and active.resetAt <= now then active = nil end
local bucket = observation.bucket

if observation.bucketRetryAt then
  local resetAt = active and active.kind == 'window' and active.resetAt or 0
  put(key, {
    kind = 'window',
    generation = active and active.generation or grant.generation,
    remaining = 0,
    resetAt = math.max(observation.bucketRetryAt, resetAt)
  })
elseif bucket and bucket.resetAt > now then
  if active and active.kind == 'window' and (active.generation == grant.generation or ownsProbe) then
    active.remaining = math.min(active.remaining, bucket.remaining)
    active.resetAt = math.max(active.resetAt, bucket.resetAt)
    put(key, active)
  elseif not active and ownsProbe then
    put(key, {kind = 'window', generation = grant.generation, remaining = bucket.remaining, resetAt = bucket.resetAt})
  end
end
return 'ok'
`;

function reservation(value: unknown): RateLimitReservation {
  if (typeof value === "object" && value !== null && "kind" in value) {
    if (
      value.kind === "wait" &&
      "retryAt" in value &&
      typeof value.retryAt === "number"
    )
      return { kind: "wait", retryAt: value.retryAt };
    if (
      value.kind === "granted" &&
      "key" in value &&
      typeof value.key === "string" &&
      "generation" in value &&
      typeof value.generation === "string"
    )
      return { kind: "granted", key: value.key, generation: value.generation };
  }
  throw new Error("Upstash Redis returned an invalid rate-limit reservation");
}

/**
 * An atomic rate-limit store backed by Upstash Redis over its REST API.
 * Give each bot a separate prefix and use the same prefix across its isolates.
 */
export function upstashRateLimitStore(options: {
  url: string;
  token: string;
  prefix?: string;
}): RateLimitStore {
  const prefix = `{${options.prefix ?? "discord0"}}:rl:v2`;
  const keys = ["routes", "buckets", "expiry", "requests", "global-reset"].map(
    (name) => `${prefix}:${name}`,
  );
  const headers = {
    Authorization: `Bearer ${options.token}`,
    "Content-Type": "application/json",
  };

  async function evaluate(
    operation: keyof RateLimitStore,
    ...args: object[]
  ): Promise<string> {
    const response = await fetch(options.url, {
      method: "POST",
      headers,
      body: JSON.stringify([
        "EVAL",
        SCRIPT,
        keys.length,
        ...keys,
        operation,
        ...args.map((arg) => JSON.stringify(arg)),
      ]),
    });
    if (!response.ok)
      throw new Error(`Upstash Redis returned HTTP ${response.status}`);
    const payload: unknown = await response.json();
    if (
      typeof payload !== "object" ||
      payload === null ||
      !("result" in payload) ||
      typeof payload.result !== "string"
    )
      throw new Error("Upstash Redis returned an invalid script result");
    return payload.result;
  }

  return {
    async reserve(attempt) {
      return reservation(JSON.parse(await evaluate("reserve", attempt)));
    },
    async observe(attempt, grant, observation) {
      await evaluate("observe", attempt, grant, observation);
    },
  };
}
