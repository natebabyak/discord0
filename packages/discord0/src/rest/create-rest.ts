import { createBaseREST } from "./create-base-rest";
import { RateLimiter } from "./rate-limits/rate-limiter";
import type { RESTOptions } from "./types";

/** Paths, parameters, bodies, and results are inferred from Discord's OpenAPI spec. */
export function createREST(options: RESTOptions = {}) {
  return createBaseREST({ ...options, scheduler: new RateLimiter(options) });
}
