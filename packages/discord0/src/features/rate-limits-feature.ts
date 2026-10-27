import { RateLimiter } from "../rest/rate-limits/rate-limiter";
import type { RateLimitOptions } from "../rest/rate-limits/types";
import { defineFeature } from "./define-feature";

export function rateLimitsFeature(options: RateLimitOptions = {}) {
  return defineFeature({
    name: "rateLimits",
    create: () => ({ rateLimits: new RateLimiter(options) }),
  });
}
export type { RateLimitsFeatureAPI } from "./contracts/rate-limits";
