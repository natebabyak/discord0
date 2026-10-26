import type { StandardSchemaV1 } from "@standard-schema/spec";

type TaskExpression = `${string} ${string} ${string} ${string} ${string}`;

export class Task<Input = undefined> {
  expression: TaskExpression;
  timezone: string;

  constructor(
    expression: TaskExpression,
    timezone: string = "UTC",
    readonly schema?: StandardSchemaV1<unknown, Input>,
  ) {
    this.expression = expression;
    this.timezone = timezone;
  }

  validator<const Schema extends StandardSchemaV1>(schema: Schema) {
    return Task<StandardSchemaV1.InferOutput<Schema>>;
  }

  handler(run: (args: { input: Input }) => Promise<void>) {
    return {
      run,
    };
  }
}

export function createTask({
  expression,
}: {
  expression: TaskExpression;
}): Task {
  return new Task(expression);
}
