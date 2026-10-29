import {
  commandsFeature,
  createClient,
  httpFeature,
  interactionsFeature,
  serverFeature,
  tasksFeature,
} from "discord0";

import { commands } from "./commands";
import digest from "./tasks/digest";

export const app = createClient({
  features: {
    interactions: interactionsFeature(),
    commands: commandsFeature({ commands }),
    http: httpFeature(),
    server: serverFeature({ port: Number(process.env.PORT ?? 3000) }),
    tasks: tasksFeature({ tasks: { digest } }),
  },
});
