export interface ValidationIssue {
  message: string;
}

export class ValidationError extends Error {
  constructor(readonly issues: readonly ValidationIssue[]) {
    super(issues.map((issue) => issue.message).join("; "));
    this.name = "ValidationError";
  }
}
