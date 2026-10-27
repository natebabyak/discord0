import { DiscordAPIError } from "./discord-api-error";
import type { BaseRESTOptions } from "./types";

/** Apply Discord authentication, scheduling, and API error handling to requests. */
export function createDiscordTransport(options: BaseRESTOptions) {
  const transport = options.fetch ?? ((request: Request) => fetch(request));
  return async (request: Request): Promise<Response> => {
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
    const response = options.scheduler
      ? await options.scheduler.request(request, transport, !tokenRoute)
      : await transport(
          new Request(request, {
            body: request.clone().body,
            redirect: "error",
          }),
        );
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
  };
}
