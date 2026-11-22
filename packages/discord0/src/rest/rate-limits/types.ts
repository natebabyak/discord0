import type { RateLimitStore } from "./store";

export interface RateLimitOptions {
  /** Number of retries after 429 responses. Other errors are never replayed. */
  maxRetries?: number;
  /** Margin added to Discord's reset times (milliseconds). */
  offsetMs?: number;
  /**
   * Shared rate-limit state. Defaults to a private in-memory store per client.
   * Pass one store to every client that shares a bot token across isolates.
   */
  store?: RateLimitStore;
}
