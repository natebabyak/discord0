import createClient from "openapi-fetch";

import { Discord0Error } from "../errors";
import type { paths } from "../generated/discord-api";
import { DiscordAPIError } from "./discord-api-error";
import { RateLimiter } from "./rate-limits/rate-limiter";
import type { RESTOptions } from "./types";

/** Typed Discord REST requests with mandatory bucket and global rate limiting. */
export function createREST(options: RESTOptions = {}) {
  const limiter = new RateLimiter(options);
  const transport = options.fetch ?? ((request: Request) => fetch(request));
  return createClient<paths>({
    baseUrl: "https://discord.com/api/v10",
    fetch: async (request: Request): Promise<Response> => {
      const url = new URL(request.url);
      if (
        url.origin !== "https://discord.com" ||
        !url.pathname.startsWith("/api/v10/")
      )
        throw new Discord0Error(
          "INVALID_REST_REQUEST",
          `Discord REST requests must use https://discord.com/api/v10, not ${url.origin}${url.pathname}`,
        );
      const tokenRoute =
        /^\/api\/v10\/(?:interactions\/|webhooks\/[^/]+\/[^/]+)/.test(
          url.pathname,
        );
      const commandSyncRoute =
        (request.method === "GET" &&
          url.pathname === "/api/v10/applications/@me") ||
        (request.method === "PUT" &&
          /^\/api\/v10\/applications\/[^/]+\/(?:guilds\/[^/]+\/)?commands$/.test(
            url.pathname,
          ));
      if (commandSyncRoute && !options.token?.trim())
        throw new Discord0Error(
          "MISSING_BOT_TOKEN",
          "DISCORD_BOT_TOKEN is unset, so commands can't sync",
        );
      if (tokenRoute) request.headers.delete("Authorization");
      else if (options.token)
        request.headers.set("Authorization", `Bot ${options.token}`);
      request.headers.set(
        "User-Agent",
        "DiscordBot (https://github.com/natebabyak/discord0, 0.1.0-alpha.0)",
      );
      const response = await limiter.request(
        request,
        url.pathname,
        transport,
        !tokenRoute,
      );
      if (!response.ok) {
        const body: unknown = await response.json().catch(() => undefined);
        throw new DiscordAPIError(response, body, request);
      }
      return response;
    },
  });
}
