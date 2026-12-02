/**
 * Per-invocation lifecycle hook supplied by a host runtime to keep deferred
 * replies and background webhook work alive after the HTTP response is sent.
 *
 * @example
 * ```ts
 * import type { AppExecutionContext } from "discord0";
 *
 * const ctx: AppExecutionContext = {
 *   waitUntil: (promise) => { void promise; },
 * };
 * await app.fetch(request, ctx);
 * ```
 *
 * @see [How waitUntil keeps work alive](https://discord0.babyak.dev/guides/deferred-work/#how-waituntil-keeps-work-alive)
 */
export interface AppExecutionContext {
  /** Keeps the runtime alive until `completion` settles. */
  waitUntil(completion: Promise<void>): void;
}

/**
 * Minimal Fetch-compatible app interface accepted by every deployment adapter
 * (satisfied by `Discord` or a custom wrapper).
 *
 * @example
 * ```ts
 * import type { FetchApplication } from "discord0";
 *
 * export function wrap(app: FetchApplication): FetchApplication {
 *   return { fetch: (req, ctx) => app.fetch(req, ctx) };
 * }
 * ```
 *
 * @see [Switching adapters](https://discord0.babyak.dev/guides/switching-adapters/)
 */
export interface FetchApplication {
  /** Path registered for signed interactions, if the app advertises one. */
  readonly interactionsPath?: string;
  fetch(
    request: Request,
    execution?: AppExecutionContext,
  ): Response | Promise<Response>;
}
