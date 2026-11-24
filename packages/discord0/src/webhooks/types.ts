import type { WebhookContext, WebhookRequest } from "./context";

type Awaitable<T> = T | Promise<T>;

/**
 * Verifies an incoming outside-API webhook request before its handler runs.
 * Return `true` to accept, `false` to reply `401`, or a custom `Response`.
 * Throwing also replies `401`.
 *
 * @see [Verifying webhook requests](https://discord0.babyak.dev/guides/webhooks/#verifying-requests)
 */
export type WebhookVerifier = (
  request: WebhookRequest,
) => Awaitable<boolean | Response>;

/**
 * Options passed as the second argument to `app.webhook(path, options, handler)`.
 *
 * @see [Outside-API webhooks](https://discord0.babyak.dev/guides/webhooks/)
 */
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

/**
 * Object form of `app.webhook(config, handler)` combining `path` with
 * {@link WebhookOptions}.
 *
 * @see [Outside-API webhooks](https://discord0.babyak.dev/guides/webhooks/)
 */
export interface WebhookConfig extends WebhookOptions {
  /** The exact path to serve, such as `/webhooks/github`. */
  path: string;
}

/**
 * Handler for an `app.webhook()` route. Return a `Response`, or return nothing
 * to answer `204 No Content`.
 *
 * @see [The webhook context](https://discord0.babyak.dev/guides/webhooks/#the-webhook-context)
 */
export type WebhookHandler = (c: WebhookContext) => Awaitable<Response | void>;

/**
 * Registered webhook route metadata exposed on `app.webhooks` and read by
 * `discord0 deploy`.
 *
 * @see [How each host routes webhooks](https://discord0.babyak.dev/guides/webhooks/#how-each-host-routes-webhooks)
 */
export interface WebhookData {
  readonly path: string;
  readonly methods: readonly string[];
}
