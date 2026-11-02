import { commandsFeature, createClient, interactionsFeature } from "discord0";
import { commands } from "./commands";

export function createApp(token?: string) {
  return createClient({
    rest: { token },
    features: {
      interactions: interactionsFeature(),
      commands: commandsFeature({ commands }),
    },
  });
}
