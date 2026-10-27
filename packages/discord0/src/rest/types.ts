import type { createBaseREST } from "./create-base-rest";
import type { RateLimitOptions } from "./rate-limits/types";

export interface BaseRESTOptions {
  token?: string;
  /** Injectable transport, useful for proxies and tests. */
  fetch?: (request: Request) => Promise<Response>;
  scheduler?: RequestScheduler;
}

export interface RequestScheduler {
  request(
    request: Request,
    transport: (request: Request) => Promise<Response>,
    global: boolean,
  ): Promise<Response>;
}
export interface RESTOptions
  extends Omit<BaseRESTOptions, "scheduler">, RateLimitOptions {}

export type DiscordREST = ReturnType<typeof createBaseREST>;
