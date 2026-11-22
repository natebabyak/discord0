import type { WebhookContext, WebhookRequest } from "./context";

type Awaitable<T> = T | Promise<T>;

/**
 * Checks that a request came from the outside API, such as by its HMAC
 * signature. Return `true` to accept it, `false` to answer `401`, or a
 * `Response` to answer with that instead. A verifier that throws answers `401`.
 */
export type WebhookVerifier = (
  request: WebhookRequest,
) => Awaitable<boolean | Response>;

export interface WebhookOptions {
  /**
   * Checks each request before the handler runs. Pass `false` to accept
   * unverified requests, for an endpoint that checks them itself.
   */
  verify: WebhookVerifier | false;
  /** HTTP methods to accept (default: `["POST"]`); others answer `405`. */
  methods?: readonly string[];
  /** Request body limit in bytes (default: the app's `maxBodyBytes`, or 1,048,576). */
  maxBodyBytes?: number;
}

export interface WebhookConfig extends WebhookOptions {
  /** The exact path to serve, such as `/webhooks/github`. */
  path: string;
}

/** Return a `Response`, or nothing to answer `204 No Content`. */
export type WebhookHandler = (c: WebhookContext) => Awaitable<Response | void>;

/** A registered webhook route, as `discord0 deploy` reads it from `app.webhooks`. */
export interface WebhookData {
  readonly path: string;
  readonly methods: readonly string[];
}
