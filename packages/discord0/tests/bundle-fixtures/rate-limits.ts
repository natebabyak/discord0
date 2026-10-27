import { createClient, rateLimitsFeature, restFeature } from "discord0";
export const app = createClient({
  features: [rateLimitsFeature(), restFeature()],
});
