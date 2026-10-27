import { createClient } from "discord0/core";
import { restFeature } from "discord0/features/rest";
import { tasksFeature } from "discord0/features/tasks";
export const app = createClient({
  features: { rest: restFeature(), tasks: tasksFeature() },
});
