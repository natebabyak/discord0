import { errorDocsUrl } from "../errors";

/** Likely causes and fixes for the Discord errors bots hit most. */
const hints: Record<number, string> = {
  0: "Discord rejected the credentials. Reset the bot token (Developer Portal → Bot → Reset Token) and update DISCORD_BOT_TOKEN.",
  10003:
    "The channel doesn't exist, or the bot can't see it. Check the channel ID and the bot's View Channel permission.",
  10004:
    "The bot isn't in that server. Invite it with the bot and applications.commands scopes.",
  10008:
    "The message was deleted, or belongs to another channel. Check the channel and message IDs.",
  10015:
    "The webhook was deleted or its token is wrong. Copy its URL again from Integrations → Webhooks.",
  10062:
    "The interaction token expired or was already used. Discord requires an initial response within 3 seconds: don't block before replying, or lower autoDeferAfterMs so discord0 defers sooner.",
  20012:
    "The token belongs to another application. Check that APPLICATION_ID and DISCORD_BOT_TOKEN come from the same app in the Developer Portal.",
  30032:
    "The server has reached its command limit. Remove guild commands or group them into subcommands with app.route().",
  30034:
    "Discord allows 200 command creations per day per server. Sync less often (discord0 dev syncs only when commands change), or wait for the limit to reset.",
  40060:
    "The interaction was already answered. Use c.editReply() or c.followUp() for later messages.",
  50001:
    "The bot lacks access. For guild command sync, invite it to the server with the applications.commands scope; for channels, grant View Channel.",
  50013:
    "The bot lacks a permission for this action. Grant it in Server Settings → Roles, or in the channel's permission overrides.",
  50035:
    "Discord rejected fields in the request body; they are listed above. For command sync, check names, descriptions, and option order (required options first).",
};

function hintFor(status: number, code: number | undefined): string | undefined {
  if (code !== undefined && hints[code]) return hints[code];
  if (status === 401) return hints[0];
  if (status === 403) return hints[50013];
  if (status === 429)
    return "Discord rate-limited the request beyond discord0's retries. Share one rateLimitStore across isolates so they respect the global limit together.";
  if (status >= 500)
    return "Discord had a server error. Retry later; check https://discordstatus.com.";
  return undefined;
}

/**
 * Discord's nested `errors` object, flattened to `field.path: message` lines:
 * `{ content: { _errors: [{ message }] } }` becomes `content: message`.
 */
function flattenErrors(errors: unknown, path: string[] = []): string[] {
  if (typeof errors !== "object" || errors === null) return [];
  const lines: string[] = [];
  for (const [key, value] of Object.entries(errors)) {
    if (key === "_errors" && Array.isArray(value)) {
      for (const issue of value)
        lines.push(
          `${path.join(".") || "body"}: ${(issue as { message?: string })?.message ?? JSON.stringify(issue)}`,
        );
    } else lines.push(...flattenErrors(value, [...path, key]));
  }
  return lines;
}

/** Hides webhook and interaction tokens, which are secrets, in a logged path. */
function redact(path: string): string {
  return path.replace(
    /\/(interactions|webhooks)\/([^/]+)\/[^/?]+/,
    "/$1/$2/:token",
  );
}

/**
 * Thrown when Discord's REST API rejects a request. Inspect `status` (HTTP
 * status), `code` (Discord JSON error code), `errors` (field-level validation
 * details), and `hint` (likely fix).
 *
 * @example
 * ```ts
 * import { DiscordAPIError } from "discord0";
 *
 * app.onError((error) => {
 *   if (error instanceof DiscordAPIError) {
 *     console.error(error.status, error.code, error.hint);
 *   }
 * });
 * ```
 *
 * @see [DISCORD_API_ERROR](https://discord0.babyak.dev/reference/errors/#discord_api_error)
 */
export class DiscordAPIError extends Error {
  /** The fixed discord0 error code; Discord's own code is in `code`. */
  readonly errorCode = "DISCORD_API_ERROR" as const;
  /** The HTTP status of Discord's response. */
  readonly status: number;
  /** Discord's JSON error code, such as `50013`, when the body has one. */
  readonly code: number | undefined;
  /** Discord's nested field errors, as sent, when the body has them. */
  readonly errors: unknown;
  /** Discord's message, without discord0's additions. */
  readonly discordMessage: string;
  /** The request, as `METHOD /path`, with tokens redacted. */
  readonly request: string | undefined;
  /** A likely cause and fix, for the most common Discord errors. */
  readonly hint: string | undefined;

  constructor(response: Response, body: unknown, request?: Request) {
    const error = typeof body === "object" && body !== null ? body : {};
    const discordMessage =
      "message" in error && typeof error.message === "string"
        ? error.message
        : `Discord returned HTTP ${response.status}`;
    const code =
      "code" in error && typeof error.code === "number"
        ? error.code
        : undefined;
    const errors = "errors" in error ? error.errors : undefined;
    const route = request
      ? `${request.method} ${redact(new URL(request.url).pathname.replace(/^\/api\/v10/, ""))}`
      : undefined;
    const hint = hintFor(response.status, code);
    const fields = flattenErrors(errors);
    super(
      [
        `[DISCORD_API_ERROR] ${discordMessage} (HTTP ${response.status}${code === undefined ? "" : `, code ${code}`}${route ? `, ${route}` : ""})`,
        ...fields.map((line) => `  - ${line}`),
        ...(hint ? [`  Fix: ${hint}`] : []),
        `  Docs: ${errorDocsUrl("DISCORD_API_ERROR")}, https://discord.com/developers/docs/topics/opcodes-and-status-codes#json`,
      ].join("\n"),
    );
    this.name = "DiscordAPIError";
    this.status = response.status;
    this.code = code;
    this.errors = errors;
    this.discordMessage = discordMessage;
    this.request = route;
    this.hint = hint;
  }
}
