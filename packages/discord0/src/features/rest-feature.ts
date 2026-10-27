import { createBaseREST } from "../rest/create-base-rest";
import type { RestFeatureOptions } from "./contracts/rest";
import { rateLimitsContract } from "./contracts/rate-limits";
import { defineFeature } from "./define-feature";

export function restFeature(options: RestFeatureOptions = {}) {
  return defineFeature({ name: "rest", optional: [rateLimitsContract], create: ({ rateLimits }) => ({
    rest: createBaseREST({ ...options, token: options.token ?? globalThis.process?.env.BOT_TOKEN ?? globalThis.process?.env.DISCORD_TOKEN, scheduler: rateLimits }),
  }) });
}
export type { RestFeatureAPI, RestFeatureOptions } from "./contracts/rest";
