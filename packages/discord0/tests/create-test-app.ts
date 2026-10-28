import { createClient } from "../src/client/create-client";
import { commandsFeature } from "../src/features/commands-feature";
import { componentsFeature } from "../src/features/components-feature";
import { interactionsFeature } from "../src/features/interactions-feature";
import { modalsFeature } from "../src/features/modals-feature";
import type { RouterOptions } from "../src/interactions/router-types";
import type { DiscordREST } from "../src/rest/types";

/** Integration tests explicitly select the handler features they exercise. */
export function createTestApp(rest: DiscordREST, options: RouterOptions = {}) {
  return createClient({
    rest,
    features: {
      interactions: interactionsFeature(options),
      commands: commandsFeature(),
      components: componentsFeature(),
      modals: modalsFeature(),
    },
  });
}
