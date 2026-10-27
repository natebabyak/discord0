import type { StandardSchemaV1 } from "@standard-schema/spec";

export class ValidationError extends Error {
  constructor(readonly issues: readonly StandardSchemaV1.Issue[]) {
    super(issues.map((issue) => issue.message).join("; "));
    this.name = "ValidationError";
  }
}
