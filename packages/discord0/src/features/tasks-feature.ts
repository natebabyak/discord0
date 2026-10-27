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
      const tasks = new Map<string, TaskDefinition>();
      const registerTask = (name: string, task: TaskDefinition): void => {
        if (tasks.has(name)) throw new Error(`Duplicate task: ${name}`);
        tasks.set(name, task);
      };
      for (const [name, task] of Object.entries(options.tasks ?? {}))
        registerTask(name, task);
      return {
        get tasks() {
          return new Map(tasks);
        },
        registerTask,
        async runTask(name: string, input?: unknown): Promise<void> {
          const task = tasks.get(name);
          if (!task) throw new Error(`Unknown task: ${name}`);
          await task.execute(input, { rest });
        },
      } satisfies TasksFeatureAPI;
    },
  });
}
