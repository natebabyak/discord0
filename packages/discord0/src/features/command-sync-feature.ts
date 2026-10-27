import { syncCommands } from "../commands/sync-commands";
import { commandsContract } from "./contracts/commands";
import { restContract } from "./contracts/rest";
import { defineFeature } from "./define-feature";

export interface CommandSyncFeatureOptions {
  applicationId?: string;
  guildId?: string;
}
export interface CommandSyncFeatureAPI {
  readonly applicationId: string | undefined;
  syncCommands(options?: { guildId?: string }): ReturnType<typeof syncCommands>;
}

export function commandSyncFeature(options: CommandSyncFeatureOptions = {}) {
  return defineFeature({
    name: "commandSync",
    requires: [restContract, commandsContract],
    create: (context) => {
      let applicationId =
        options.applicationId ??
        globalThis.process?.env.APPLICATION_ID ??
        globalThis.process?.env.DISCORD_APPLICATION_ID;
      return {
        get applicationId() {
          return applicationId;
        },
        async syncCommands(next: { guildId?: string } = {}) {
          if (applicationId === undefined) {
            const application = await context.rest.GET("/applications/@me");
            if (!application.data)
              throw new Error("Discord did not return the current application");
            applicationId = application.data.id;
          }
          return syncCommands(context.rest, applicationId, context.commands, {
            guildId: next.guildId ?? options.guildId,
          });
        },
      } satisfies CommandSyncFeatureAPI;
    },
  });
}
