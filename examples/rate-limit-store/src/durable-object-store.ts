import type { RateLimitStore } from "discord0";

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
 *     const id = env.RATE_LIMIT.idFromName("discord0");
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

type StoreMethod = keyof RateLimitStore;
type StoreCall = {
  [Method in StoreMethod]: {
    method: Method;
    args: Parameters<RateLimitStore[Method]>;
  };
}[StoreMethod];

/** Client side: turns Durable Object `fetch` into a {@link RateLimitStore}. */
export function durableObjectRateLimitStore(
  stub: DurableObjectStub,
): RateLimitStore {
  async function call<Method extends StoreMethod>(
    body: Extract<StoreCall, { method: Method }>,
  ): Promise<Awaited<ReturnType<RateLimitStore[Method]>>> {
    const response = await stub.fetch("https://rate-limit/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok)
      throw new Error(`RateLimitObject returned HTTP ${response.status}`);
    return response.json() as Promise<
      Awaited<ReturnType<RateLimitStore[Method]>>
    >;
  }

  return {
    reserve: (...args) => call<"reserve">({ method: "reserve", args }),
    async observe(...args) {
      await call<"observe">({ method: "observe", args });
    },
  };
}

/**
 * Durable Object class body. Copy into a Worker module and export it as
 * `RateLimitObject`. Use a MemoryRateLimitStore for that object's bot token.
 */
export async function handleRateLimitObjectRequest(
  request: Request,
  store: RateLimitStore,
): Promise<Response> {
  const body = (await request.json()) as StoreCall;
  switch (body.method) {
    case "reserve":
      return Response.json(await store.reserve(...body.args));
    case "observe":
      await store.observe(...body.args);
      return Response.json(null);
    default:
      return new Response("Unknown store operation", { status: 400 });
  }
}
