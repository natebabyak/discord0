import { Discord0Error } from "../errors";
import type { DiscordREST } from "../rest/types";
import type { CommandData } from "./types";

export interface CommandSyncOptions {
  applicationId?: string;
  guildId?: string;
}

/** Explicitly bulk-replace the definitions in one Discord command scope. */
export async function syncCommands(
  rest: DiscordREST,
  commands: readonly CommandData[],
  options: CommandSyncOptions = {},
) {
  let applicationId =
    options.applicationId ||
    globalThis.process?.env.APPLICATION_ID ||
    globalThis.process?.env.DISCORD_APPLICATION_ID;
  if (!applicationId) {
    try {
      const application = await rest.GET("/applications/@me");
      if (!application.data)
        throw new Error("Discord did not return the current application");
      applicationId = application.data.id;
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : String(cause);
      throw new Discord0Error(
        "APPLICATION_NOT_FOUND",
        `Failed to resolve the Discord application: ${detail.split("\n")[0]}. Set APPLICATION_ID to your Discord application ID.`,
        { cause },
      );
    }
  }
  const body = [...commands];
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
