import { createClient } from "discord0/core";
export const app = createClient({ features: {}, rest: { maxRetries: 2 } });
