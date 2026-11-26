import type { InteractionMessages } from "./messages";
import type { InteractionResponse } from "./types";

export interface InteractionHandlingOptions {
  delay: number;
  ephemeral: boolean;
  messages: Required<InteractionMessages>;
  reportError: (error: unknown) => void;
}

/**
 * Result returned by `app.dispatch(interaction)`: the initial HTTP
 * {@link InteractionResponse} and a `completion` promise to pass to the host's
 * `waitUntil` for deferred work.
 *
 * @see [How waitUntil keeps work alive](https://discord0.babyak.dev/guides/deferred-work/#how-waituntil-keeps-work-alive)
 */
export interface InteractionDispatch {
  /** The initial response to send as the HTTP reply. It rejects when handling fails before one exists. */
  response: Promise<InteractionResponse>;
  /**
   * Settles when handling finishes, including deferred work. It never
   * rejects. Pass it to the host's `waitUntil` to keep deferred work alive on
   * serverless runtimes.
   */
  completion: Promise<void>;
}
