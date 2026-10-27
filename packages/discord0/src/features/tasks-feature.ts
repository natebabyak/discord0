import { TaskRegistry } from "../tasks/task-registry";
import type { TaskDefinition } from "../tasks/types";
import { restContract } from "./contracts/rest";
import { defineFeature } from "./define-feature";

export interface TasksFeatureAPI {
  readonly tasks: ReadonlyMap<string, TaskDefinition>;
  registerTask(name: string, task: TaskDefinition): void;
  runTask(name: string, input?: unknown): Promise<void>;
}
export interface TasksFeatureOptions {
  tasks?: Readonly<Record<string, TaskDefinition>>;
}

export function tasksFeature(options: TasksFeatureOptions = {}) {
  return defineFeature({
    name: "tasks",
    requires: [restContract],
    create: ({ rest }) => {
      const registry = new TaskRegistry();
      for (const [name, task] of Object.entries(options.tasks ?? {}))
        registry.register(name, task);
      return {
        get tasks() {
          return registry.definitions;
        },
        registerTask(name: string, task: TaskDefinition): void {
          registry.register(name, task);
        },
        async runTask(name: string, input?: unknown): Promise<void> {
          await registry.run(name, input, { rest });
        },
      } satisfies TasksFeatureAPI;
    },
  });
}
