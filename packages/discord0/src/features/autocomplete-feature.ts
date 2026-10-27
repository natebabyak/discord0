import { ApplicationCommandType, InteractionType } from "discord-api-types/v10";

import { AutocompleteContext } from "../interactions/contexts/autocomplete-context";
import { handleAutocomplete } from "../interactions/handle-autocomplete";
import { commandsContract } from "./contracts/commands";
import { interactionsContract } from "./contracts/interactions";
import { restContract } from "./contracts/rest";
import { defineFeature } from "./define-feature";

/** Installs autocomplete routing; it does not add unrelated client methods. */
export function autocompleteFeature() {
  return defineFeature({
    name: "autocomplete",
    requires: [restContract, interactionsContract, commandsContract],
    create: (context) => {
      const { rest, router } = context;
      router.route(
        InteractionType.ApplicationCommandAutocomplete,
        async (interaction, respond) => {
          const ctx = new AutocompleteContext(interaction, rest, respond);
          const command = context.commands.find(
            (candidate) =>
              (candidate.data.type ?? ApplicationCommandType.ChatInput) ===
                ApplicationCommandType.ChatInput &&
              candidate.data.name === interaction.data.name,
          );
          await handleAutocomplete(
            ctx,
            command?.autocomplete?.bind(command),
            router.handlingOptions(interaction),
          );
        },
      );
      return {};
    },
  });
}
