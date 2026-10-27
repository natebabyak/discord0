import { createREST } from "../rest/create-rest";
import type { RestFeatureOptions } from "./contracts/rest";
import { defineFeature } from "./define";

export function restFeature(options: RestFeatureOptions = {}) {
  return defineFeature({
    name: "rest",
    create: () => ({
      rest: createREST({
        ...options,
        token:
          options.token ??
          globalThis.process?.env.BOT_TOKEN ??
          globalThis.process?.env.DISCORD_TOKEN,
      }),
    }),
  });
}
export type { RestFeatureAPI, RestFeatureOptions } from "./contracts/rest";
