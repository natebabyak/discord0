/**
 * Custom fallback replies passed to `new Discord({ messages })`. discord0
 * sends them when a handler throws, no handler matches, or a handler returns
 * without responding. They are ephemeral, except an error after a public
 * deferral, which edits the deferred reply.
 *
 * @example
 * ```ts
 * import { Discord, type InteractionMessages } from "discord0";
 *
 * const messages: InteractionMessages = {
 *   error: "Oops, something went wrong.",
 * };
 * const app = new Discord({ messages });
 * ```
 *
 * @see [Fallback messages and lifecycle hooks](https://discord0.babyak.dev/guides/deferred-work/#fallback-messages-and-lifecycle-hooks)
 */
export interface InteractionMessages {
  /** When a handler throws (default: `"Something went wrong while handling this interaction."`). */
  error?: string;
  /** When no handler matches the interaction (default: `"This interaction is no longer available."`). */
  unavailable?: string;
  /** When a handler returns without replying (default: `"This interaction did not produce a response."`). */
  noResponse?: string;
}

export const defaultMessages = {
  error: "Something went wrong while handling this interaction.",
  unavailable: "This interaction is no longer available.",
  noResponse: "This interaction did not produce a response.",
} as const satisfies Required<InteractionMessages>;

/** Merge app overrides with the built-in fallbacks. */
export function resolveMessages(
  messages: InteractionMessages | undefined,
): Required<InteractionMessages> {
  return {
    error: messages?.error ?? defaultMessages.error,
    unavailable: messages?.unavailable ?? defaultMessages.unavailable,
    noResponse: messages?.noResponse ?? defaultMessages.noResponse,
  };
}
