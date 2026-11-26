import { Discord0Error } from "../errors";
export interface ValidationIssue {
  message: string;
}

/**
 * Thrown when an incoming interaction's options do not match the command's
 * definition, usually because commands have not been synced with Discord after
 * a change. Its code is `INVALID_COMMAND_OPTIONS`, and `error.issues` holds the
 * mismatch. discord0 checks options before the handler runs, so the error
 * reaches `app.onError()`.
 *
 * @example
 * ```ts
 * import { ValidationError } from "discord0";
 *
 * app.onError((error) => {
 *   if (error instanceof ValidationError) console.error(error.issues);
 * });
 * ```
 *
 * @see [INVALID_COMMAND_OPTIONS](https://discord0.babyak.dev/reference/errors/#invalid_command_options)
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
