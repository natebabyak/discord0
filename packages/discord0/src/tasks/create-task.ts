import type { StandardSchemaV1 } from "@standard-schema/spec";

import type { DiscordREST } from "../client";
import { validate } from "../validation";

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

/** Schedule metadata is consumed by your scheduler; no always-on timer is started. */
export class Task<Input = undefined> {
  private constructor(
    readonly expression: TaskExpression,
    readonly timezone = "UTC",
    readonly schema?: StandardSchemaV1<unknown, Input>,
  ) {
    if (expression.trim().split(/\s+/).length !== 5)
      throw new TypeError("Tasks require a five-field cron expression");
    new Intl.DateTimeFormat("en", { timeZone: timezone });
  }

  static create({ expression, timezone }: TaskConfig): Task {
    return new Task(expression, timezone);
  }

  validator<Schema extends StandardSchemaV1>(
    schema: Schema,
  ): Task<StandardSchemaV1.InferOutput<Schema>> {
    return new Task(this.expression, this.timezone, schema);
  }

  handler(
    run: (args: { input: Input; ctx: TaskContext }) => void | Promise<void>,
  ): TaskDefinition {
    return {
      kind: "task",
      expression: this.expression,
      timezone: this.timezone,
      execute: async (raw, ctx) => {
        if (!this.schema && raw !== undefined)
          throw new TypeError("Task input requires a validator");
        // The no-schema builder's Input is undefined; other inputs pass through validate.
        const input = this.schema
          ? await validate(this.schema, raw)
          : (undefined as Input);
        await run({ input, ctx });
      },
    };
  }
}

export function createTask({ expression, timezone }: TaskConfig): Task {
  return Task.create({ expression, timezone });
}
