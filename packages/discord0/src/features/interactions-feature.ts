import { InteractionDispatcher } from "../interactions/interaction-dispatcher";
import type { RouterOptions } from "../interactions/router-types";
import { defineFeature } from "./define";

export function interactionsFeature(options: RouterOptions = {}) {
  return defineFeature({
    name: "interactions",
    create: ({ rest }) => ({
      router: new InteractionDispatcher(rest, options),
    }),
  });
}
export type { InteractionsFeatureAPI } from "./contracts/interactions";
