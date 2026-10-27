import { ApplicationCommandType, InteractionType } from "discord-api-types/v10";

import type { CommandDefinition } from "../commands/types";
import { CommandInteractionContext } from "../interactions/contexts/command-context";
import { handleMessage } from "../interactions/handle-message";
import type {
  CommandsFeatureAPI,
  CommandsFeatureOptions,
} from "./contracts/commands";
import { interactionsContract } from "./contracts/interactions";
import { restContract } from "./contracts/rest";
import { defineFeature } from "./define-feature";

export function commandsFeature(options: CommandsFeatureOptions = {}) {
  return defineFeature({
    name: "commands",
    requires: [restContract, interactionsContract],
    create: ({ rest, router }): CommandsFeatureAPI => {
      const commands = new Map<string, CommandDefinition>();
      const register = (command: CommandDefinition): void => {
        const key = `${command.data.type ?? ApplicationCommandType.ChatInput}:${command.data.name}`;
        if (commands.has(key))
          throw new Error(`Duplicate command: ${command.data.name}`);
        commands.set(key, command);
      };
      for (const command of options.commands ?? []) register(command);
      router.route(
        InteractionType.ApplicationCommand,
        async (interaction, respond) => {
          const ctx = new CommandInteractionContext(interaction, rest, respond);
          const command = commands.get(
            `${interaction.data.type}:${interaction.data.name}`,
          );
          await handleMessage(
            ctx,
            command ? () => command.execute(ctx) : undefined,
            router.handlingOptions(interaction),
          );
        },
      );
      return {
        get commands() {
          return [...commands.values()];
        },
        register(command) {
          register(command);
          return this;
        },
      };
    },
  });
}
export type {
  CommandsFeatureAPI,
  CommandsFeatureOptions,
} from "./contracts/commands";
