import { InteractionDispatcher } from "../interactions/interaction-dispatcher";
import type { RouterOptions } from "../interactions/router-types";
import { restContract } from "./contracts/rest";
import { defineFeature } from "./define-feature";

export function interactionsFeature(options: RouterOptions = {}) {
  return defineFeature({
    name: "interactions",
    requires: [restContract],
    create: ({ rest }) => ({
      router: new InteractionDispatcher(rest, options),
    }),
  });
}
export type { InteractionsFeatureAPI } from "./contracts/interactions";
