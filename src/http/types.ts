/** Per-invocation lifecycle supplied by the host, independent of any platform SDK. */
export interface AppExecutionContext {
  waitUntil(completion: Promise<void>): void;
}

export interface FetchApplication {
  fetch(
    request: Request,
    execution?: AppExecutionContext,
  ): Response | Promise<Response>;
}

export interface InteractionHandlerOptions {
  publicKey: string;
  path?: string;
  /** Host lifecycle hook, required to finish deferred work on serverless hosts. */
  waitUntil?: (completion: Promise<void>) => void;
  maxBodyBytes?: number;
  /** Signature freshness window, in seconds (default: 300). */
  maxTimestampAge?: number;
}
