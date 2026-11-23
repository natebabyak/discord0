import { Discord0Error } from "../errors";
export interface ValidationIssue {
  message: string;
}

/**
 * An interaction's options don't match the command's definition, usually
 * because the command registered with Discord is out of date.
 */
export class ValidationError extends Discord0Error {
  override name = "ValidationError";

  constructor(readonly issues: readonly ValidationIssue[]) {
    super(
      "INVALID_COMMAND_OPTIONS",
      issues.map((issue) => issue.message).join("; "),
    );
  }
}
