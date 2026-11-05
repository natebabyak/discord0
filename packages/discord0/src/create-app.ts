import { createClient } from "./client/create-client";
import type { CommandDefinition } from "./commands/types";
import { commandsFeature } from "./features/commands-feature";
import type { HttpFeatureOptions } from "./features/contracts/http";
import { httpFeature } from "./features/http-feature";
import { interactionsFeature } from "./features/interactions-feature";

export type { AppExecutionContext } from "./http/types";

export interface AppOptions extends HttpFeatureOptions {
  botToken?: string;
  commands: Iterable<CommandDefinition>;
}

/** A command bot with a signed Fetch endpoint; importing it starts no server. */
export function createApp(options: AppOptions) {
  const { botToken, commands, ...http } = options;
  return createClient({
    rest: { token: botToken },
    features: {
      interactions: interactionsFeature(),
      commands: commandsFeature({ commands }),
      http: httpFeature(http),
    },
  });
}
