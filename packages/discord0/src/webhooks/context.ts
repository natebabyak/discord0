import {
  createMessage,
  type CreateMessageData,
  type DiscordWebhook,
  executeWebhook,
  type ExecuteWebhookData,
} from "../rest/messages";
import type { DiscordREST } from "../rest/types";

/**
 * A request to a webhook route, with its body already read so a verifier can
 * check the exact bytes that were signed.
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

  get method(): string {
    return this.request.method;
  }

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
 * What a webhook handler receives: the verified request, `waitUntil` to keep
 * work alive after the response, and a few ways to post to Discord.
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
   * Keeps `promise` running after the handler returns its response, as long as
   * the host allows. A rejection is logged. Return a fast response, then post:
   *
   * ```ts
   * c.waitUntil(c.send(channelId, "Deployed!"));
   * return new Response(null, { status: 202 });
   * ```
   */
  waitUntil(promise: Promise<unknown>): void {
    this.#waitUntil(promise);
  }

  /** Posts a message to a channel as the bot, and returns it. */
  send(channelId: string, data: string | CreateMessageData) {
    return createMessage(this.#rest(), channelId, data);
  }

  /**
   * Posts a message through a Discord webhook, by its URL or `{ id, token }`,
   * and returns it. Webhooks need no bot token.
   */
  executeWebhook(webhook: DiscordWebhook, data: string | ExecuteWebhookData) {
    return executeWebhook(this.#rest(), webhook, data);
  }
}
