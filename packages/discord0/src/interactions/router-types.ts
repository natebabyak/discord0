import type { InteractionMessages } from "./messages";
import type { InteractionResponse } from "./types";

export interface InteractionHandlingOptions {
  delay: number;
  ephemeral: boolean;
  messages: Required<InteractionMessages>;
  reportError: (error: unknown) => void;
}

export interface InteractionDispatch {
  response: Promise<InteractionResponse>;
  /** Pass to the host's waitUntil to keep deferred work alive on serverless runtimes. */
  completion: Promise<void>;
}
