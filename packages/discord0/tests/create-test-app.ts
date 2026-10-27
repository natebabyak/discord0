import { createClient } from "../src/client/create-client";
import { autocompleteFeature } from "../src/features/autocomplete-feature";
import { commandsFeature } from "../src/features/commands-feature";
import { componentsFeature } from "../src/features/components-feature";
import { defineFeature } from "../src/features/define-feature";
import { interactionsFeature } from "../src/features/interactions-feature";
import { modalsFeature } from "../src/features/modals-feature";
import type { RouterOptions } from "../src/interactions/router-types";
import type { DiscordREST } from "../src/rest/types";

/** Integration tests explicitly select the handler features they exercise. */
export function createTestApp(rest: DiscordREST, options: RouterOptions = {}) {
  return createClient({
    features: [
      defineFeature({ name: "rest", create: () => ({ rest }) }),
      interactionsFeature(options),
      commandsFeature(),
      componentsFeature(),
      modalsFeature(),
      autocompleteFeature(),
    ],
  });
}
