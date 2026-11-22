import type { RateLimitBucket, RateLimitStore } from "discord0";

/**
 * Sketch of a Cloudflare Durable Object that owns rate-limit state for one
 * bot token. The Worker calls `stub.fetch` for each store method; the object
 * keeps the same shape as {@link MemoryRateLimitStore} in memory.
 *
 * Wire it from the Worker:
 *
 * ```ts
 * import { Discord } from "discord0";
 * import { durableObjectRateLimitStore } from "./durable-object-store";
 *
 * export { RateLimitObject };
 *
 * export default {
 *   fetch(request: Request, env: Env, ctx: ExecutionContext) {
 *     const id = env.RATE_LIMIT.idFromName(env.DISCORD_BOT_TOKEN);
 *     const app = new Discord({
 *       token: env.DISCORD_BOT_TOKEN,
 *       publicKey: env.DISCORD_PUBLIC_KEY,
 *       rateLimitStore: durableObjectRateLimitStore(env.RATE_LIMIT.get(id)),
 *     });
 *     return app.fetch(request, ctx);
 *   },
 * };
 * ```
 *
 * Bind the object in `wrangler.json`:
 *
 * ```json
 * {
 *   "durable_objects": {
 *     "bindings": [{ "name": "RATE_LIMIT", "class_name": "RateLimitObject" }]
 *   }
 * }
 * ```
 */

export interface DurableObjectStub {
  fetch(input: string | URL | Request, init?: RequestInit): Promise<Response>;
}

type StoreMethod =
  | "getRouteHash"
  | "setRouteHash"
  | "getBucket"
  | "setBucket"
  | "getGlobalReset"
  | "setGlobalReset"
  | "reserveGlobal";

/** Client side: turns Durable Object `fetch` into a {@link RateLimitStore}. */
export function durableObjectRateLimitStore(
  stub: DurableObjectStub,
): RateLimitStore {
  async function call<T>(method: StoreMethod, args: unknown[]): Promise<T> {
    const response = await stub.fetch("https://rate-limit/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ method, args }),
    });
    if (!response.ok)
      throw new Error(
        `RateLimitObject ${response.status}: ${await response.text()}`,
      );
    return (await response.json()) as T;
  }

  return {
    getRouteHash: (route) => call("getRouteHash", [route]),
    setRouteHash: (route, hash) => call("setRouteHash", [route, hash]),
    getBucket: (key) => call("getBucket", [key]),
    setBucket: (key, bucket) => call("setBucket", [key, bucket]),
    getGlobalReset: () => call("getGlobalReset", []),
    setGlobalReset: (until) => call("setGlobalReset", [until]),
    reserveGlobal: (now, count) => call("reserveGlobal", [now, count]),
  };
}

/**
 * Durable Object class body. Copy into a Worker module and export it as
 * `RateLimitObject`. Uses discord0's in-memory store so the object stays the
 * single writer for that token.
 */
export async function handleRateLimitObjectRequest(
  request: Request,
  store: RateLimitStore,
): Promise<Response> {
  const body = (await request.json()) as {
    method: StoreMethod;
    args: unknown[];
  };
  const { method, args } = body;
  let result: unknown;
  switch (method) {
    case "getRouteHash":
      result = await store.getRouteHash(args[0] as string);
      break;
    case "setRouteHash":
      await store.setRouteHash(args[0] as string, args[1] as string);
      break;
    case "getBucket":
      result = await store.getBucket(args[0] as string);
      break;
    case "setBucket":
      await store.setBucket(args[0] as string, args[1] as RateLimitBucket);
      break;
    case "getGlobalReset":
      result = await store.getGlobalReset();
      break;
    case "setGlobalReset":
      await store.setGlobalReset(args[0] as number);
      break;
    case "reserveGlobal":
      result = await store.reserveGlobal(args[0] as number, args[1] as number);
      break;
    default:
      return new Response(`Unknown method: ${method}`, { status: 400 });
  }
  return Response.json(result ?? null);
}
