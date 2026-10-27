import {
  commandsFeature,
  createClient,
  httpFeature,
  interactionsFeature,
  rateLimitsFeature,
  restFeature,
  serverFeature,
  tasksFeature,
} from "discord0";

import { commands } from "./commands";
import digest from "./tasks/digest";

export const app = createClient({
  features: [
    rateLimitsFeature(),
    restFeature(),
    interactionsFeature(),
    commandsFeature({ commands }),
    httpFeature(),
    serverFeature({ port: Number(process.env.PORT ?? 3000) }),
    tasksFeature({ tasks: { digest } }),
  ],
});
