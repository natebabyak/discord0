import type { DiscordREST } from "../rest/types";

export type TaskExpression =
  `${string} ${string} ${string} ${string} ${string}`;
export interface TaskConfig {
  expression: TaskExpression;
  timezone?: string;
}
export interface TaskContext {
  rest: DiscordREST;
}
export interface TaskDefinition {
  readonly kind: "task";
  readonly expression: TaskExpression;
  readonly timezone: string;
  execute(input: unknown, ctx: TaskContext): Promise<void>;
}
