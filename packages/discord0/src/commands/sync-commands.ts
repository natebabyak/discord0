import type { DiscordREST } from "../rest/types";
import type { CommandDefinition } from "./types";

/** Explicitly bulk-replace the definitions in one Discord command scope. */
export async function syncCommands(
  rest: DiscordREST,
  applicationId: string,
  commands: readonly CommandDefinition[],
  options: { guildId?: string } = {},
) {
  const body = commands.map((command) => command.data);
  const result = options.guildId
    ? await rest.PUT(
        "/applications/{application_id}/guilds/{guild_id}/commands",
        {
          params: {
            path: {
              application_id: applicationId,
              guild_id: options.guildId,
            },
          },
          body,
        },
      )
    : await rest.PUT("/applications/{application_id}/commands", {
        params: { path: { application_id: applicationId } },
        body,
      });
  return result.data;
}
