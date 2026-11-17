import { createClient, type RESTOptions, tasksFeature } from "discord0";

import { reminder } from "./tasks";

export function createTasksApp(rest?: RESTOptions) {
  return createClient({
    features: { tasks: tasksFeature({ tasks: { reminder } }) },
    rest,
  });
}
