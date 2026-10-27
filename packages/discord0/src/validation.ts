import type { StandardSchemaV1 } from "@standard-schema/spec";

export class ValidationError extends Error {
  constructor(readonly issues: readonly StandardSchemaV1.Issue[]) {
    super(issues.map((issue) => issue.message).join("; "));
    this.name = "ValidationError";
  }
}

export async function validate<Output>(
  schema: StandardSchemaV1<unknown, Output>,
  input: unknown,
): Promise<Output> {
  const result = await schema["~standard"].validate(input);
  if (result.issues) throw new ValidationError(result.issues);
  return result.value;
}
