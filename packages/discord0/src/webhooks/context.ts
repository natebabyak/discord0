import {
  createMessage,
  type CreateMessageData,
  type DiscordWebhook,
  executeWebhook,
  type ExecuteWebhookData,
} from "../rest/messages";
import type { DiscordREST } from "../rest/types";

/**
 * Incoming webhook request passed to {@link WebhookVerifier} functions. discord0
 * reads the body first, so a verifier can check a signature over the raw
 * `body` bytes and the handler can still read `text()` or `json()`.
 *
 * @see [Verifying webhook requests](https://discord0.babyak.dev/guides/webhooks/#verifying-requests)
 */
export class WebhookRequest {
  /** The request URL, for its path and query. */
  readonly url: URL;

  constructor(
    /** The original request. Its body is already read: use `body`, `text()`, or `json()`. */
    readonly request: Request,
    /** The raw request body. */
    readonly body: Uint8Array,
  ) {
    this.url = new URL(request.url);
  }

  /** The HTTP method, such as `POST`. */
  get method(): string {
    return this.request.method;
  }

  /** The request headers. */
  get headers(): Headers {
    return this.request.headers;
  }

  /** The body as UTF-8 text. */
  text(): string {
    return new TextDecoder().decode(this.body);
  }

  /** The body parsed as JSON; throws a `SyntaxError` when it isn't JSON. */
  json<T = unknown>(): T {
    return JSON.parse(this.text()) as T;
  }
}

/**
 * Context passed to `app.webhook()` handlers after verification succeeds, or
 * for every request with `verify: false`.
 * Extends {@link WebhookRequest} with `c.waitUntil()`, `c.send()`, and
 * `c.executeWebhook()`.
 *
 * @example
 * ```ts
 * app.webhook("/webhooks/github", { verify }, (c) => {
 *   const payload = c.json<{ repository: { full_name: string } }>();
 *   c.waitUntil(c.send(channelId, `Push to ${payload.repository.full_name}`));
 *   return new Response(null, { status: 202 });
 * });
 * ```
 *
 * @see [The webhook context](https://discord0.babyak.dev/guides/webhooks/#the-webhook-context)
 */
export class WebhookContext extends WebhookRequest {
  readonly #rest: () => DiscordREST;
  readonly #waitUntil: (promise: Promise<unknown>) => void;

  constructor(
    request: Request,
    body: Uint8Array,
    rest: () => DiscordREST,
    waitUntil: (promise: Promise<unknown>) => void,
  ) {
    super(request, body);
    this.#rest = rest;
    this.#waitUntil = waitUntil;
  }

  /**
   * Keeps `promise` running after the handler returns its response, as long
   * as the host allows. discord0 logs a rejection with the code
   * `BACKGROUND_WORK_FAILED`. Return a fast response, then post:
   *
   * ```ts
   * c.waitUntil(c.send(channelId, "Deployed!"));
   * return new Response(null, { status: 202 });
   * ```
   */
  waitUntil(promise: Promise<unknown>): void {
    this.#waitUntil(promise);
  }

  /** The app's typed, rate-limited Discord REST client for this invocation. */
  get rest(): DiscordREST {
    return this.#rest();
  }

  /** Posts a message to a channel as the bot, and returns it. */
  send(channelId: string, data: string | CreateMessageData) {
    return createMessage(this.rest, channelId, data);
  }

  /**
   * Posts a message through a Discord webhook, by its URL or `{ id, token }`,
   * and returns it. Webhooks need no bot token.
   */
  executeWebhook(webhook: DiscordWebhook, data: string | ExecuteWebhookData) {
    return executeWebhook(this.rest, webhook, data);
  }
}
