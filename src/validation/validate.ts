import type { StandardSchemaV1 } from "@standard-schema/spec";

import { ValidationError } from "./validation-error";

export async function validate<Output>(
  schema: StandardSchemaV1<unknown, Output>,
  input: unknown,
): Promise<Output> {
  const result = await schema["~standard"].validate(input);
  if (result.issues) throw new ValidationError(result.issues);
  return result.value;
}
