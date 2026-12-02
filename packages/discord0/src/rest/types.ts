import type { createREST } from "./create-rest";
import type { RateLimitOptions } from "./rate-limits/types";

export interface RESTOptions extends RateLimitOptions {
  token?: string;
  /** Injectable transport, useful for proxies and tests. */
  fetch?: (request: Request) => Promise<Response>;
}

export type DiscordREST = ReturnType<typeof createREST>;

export type RESTSource = DiscordREST | (() => DiscordREST);
