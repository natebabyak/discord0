import { createClient, restFeature } from "discord0";
export const app = createClient({ features: [restFeature()] });
