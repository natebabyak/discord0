import createClient from "openapi-fetch";

import type { paths } from "../generated/discord-api";
import { createDiscordTransport } from "./create-discord-transport";
import type { BaseRESTOptions } from "./types";

/** A typed REST client whose request scheduler is explicitly supplied. */
export function createBaseREST(options: BaseRESTOptions = {}) {
  return createClient<paths>({
    baseUrl: "https://discord.com/api/v10",
    fetch: createDiscordTransport(options),
  });
}
