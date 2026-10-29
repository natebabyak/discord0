export class DiscordAPIError extends Error {
  readonly status: number;
  readonly code: number | undefined;
  readonly errors: unknown;

  constructor(response: Response, body: unknown) {
    const error = typeof body === "object" && body !== null ? body : {};
    super(
      "message" in error && typeof error.message === "string"
        ? error.message
        : `Discord returned HTTP ${response.status}`,
    );
    this.name = "DiscordAPIError";
    this.status = response.status;
    this.code =
      "code" in error && typeof error.code === "number"
        ? error.code
        : undefined;
    this.errors = "errors" in error ? error.errors : undefined;
  }
}
