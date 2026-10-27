import { createCommandLoader } from "../commands/command-loader";
import type { CommandDefinition } from "../commands/types";
import { commandsContract } from "./contracts/commands";
import { defineFeature } from "./define-feature";

export interface CommandLoadingFeatureAPI {
  loadCommands(source: string): Promise<readonly CommandDefinition[]>;
}

export function commandLoadingFeature() {
  return defineFeature({
    name: "commandLoading",
    requires: [commandsContract],
    create: (context): CommandLoadingFeatureAPI => ({
      loadCommands: createCommandLoader((command) => {
        context.register(command);
      }),
    }),
  });
}
