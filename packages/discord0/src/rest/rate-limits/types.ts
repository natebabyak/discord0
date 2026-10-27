export interface RateLimitOptions {
  /** Number of retries after 429 responses. Other errors are never replayed. */
  maxRetries?: number;
  /** Margin added to Discord's reset times (milliseconds). */
  offsetMs?: number;
}
