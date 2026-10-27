import type { RateLimiter } from "../../rest/rate-limits/rate-limiter";
import { featureContract } from "../define";

export interface RateLimitsFeatureAPI {
  readonly rateLimits: RateLimiter;
}
export const rateLimitsContract = featureContract<
  "rateLimits",
  RateLimitsFeatureAPI
>("rateLimits");
