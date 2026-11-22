/** Fallback replies when a handler fails, is missing, or never responds. */
export interface InteractionMessages {
  /** When a handler throws (default below). */
  error?: string;
  /** When no handler matches the interaction (default below). */
  unavailable?: string;
  /** When a handler returns without replying (default below). */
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
