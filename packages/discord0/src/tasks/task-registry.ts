import type { TaskContext, TaskDefinition } from "./types";

export class TaskRegistry {
  readonly #tasks = new Map<string, TaskDefinition>();

  register(name: string, task: TaskDefinition): void {
    if (this.#tasks.has(name)) throw new Error(`Duplicate task: ${name}`);
    this.#tasks.set(name, task);
  }

  get definitions(): ReadonlyMap<string, TaskDefinition> {
    return new Map(this.#tasks);
  }

  async run(name: string, input: unknown, ctx: TaskContext): Promise<void> {
    const task = this.#tasks.get(name);
    if (!task) throw new Error(`Unknown task: ${name}`);
    await task.execute(input, ctx);
  }
}
