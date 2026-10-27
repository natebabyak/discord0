import createClient from "openapi-fetch";

import { RateLimiter, type RateLimitOptions } from "./rate-limits";
import type { paths } from "./schema";

export interface RESTOptions extends RateLimitOptions {
  token?: string;
  /** Injectable transport, useful for proxies and tests. */
  fetch?: (request: Request) => Promise<Response>;
}

export class DiscordAPIError extends Error {
  readonly status: number;
  readonly code: number | undefined;
  readonly errors: unknown;

  constructor(response: Response, body: unknown) {
    const error = typeof body === "object" && body !== null ? body : {};
    super(
      "message" in error && typeof error.message === "string"
        ? error.message
        : `Discord returned HTTP ${response.status}`,
    );
    this.name = "DiscordAPIError";
    this.status = response.status;
    this.code =
      "code" in error && typeof error.code === "number"
        ? error.code
        : undefined;
    this.errors = "errors" in error ? error.errors : undefined;
  }
}

/** Paths, parameters, bodies, and results are inferred from Discord's OpenAPI spec. */
export function createREST(options: RESTOptions = {}) {
  const limiter = new RateLimiter(options);
  const transport = options.fetch ?? ((request: Request) => fetch(request));
  return createClient<paths>({
    baseUrl: "https://discord.com/api/v10",
    fetch: async (request) => {
      const url = new URL(request.url);
      if (
        url.origin !== "https://discord.com" ||
        !url.pathname.startsWith("/api/v10/")
      ) {
        throw new TypeError(
          "Discord REST requests must use https://discord.com/api/v10",
        );
      }
      const tokenRoute =
        /^\/api\/v10\/(?:interactions\/|webhooks\/[^/]+\/[^/]+)/.test(
          url.pathname,
        );
      if (tokenRoute) request.headers.delete("Authorization");
      else if (options.token)
        request.headers.set("Authorization", `Bot ${options.token}`);
      request.headers.set(
        "User-Agent",
        "DiscordBot (https://github.com/discord/discord-api-spec, 0.1.0)",
      );
      const response = await limiter.request(request, transport, !tokenRoute);
      if (!response.ok) {
        let body: unknown;
        try {
          body = await response.json();
        } catch {
          body = undefined;
        }
        throw new DiscordAPIError(response, body);
      }
      return response;
    },
  });
}

export type DiscordREST = ReturnType<typeof createREST>;
