import { Task } from "./task";
import type { TaskConfig } from "./types";

export function createTask({ expression, timezone }: TaskConfig): Task {
  return Task.create({ expression, timezone });
}
