import { createClient } from "discord0/core";
import { tasksFeature } from "discord0/features/tasks";
export const app = createClient({
  features: { tasks: tasksFeature() },
});
