import type { APIInteraction } from "discord-api-types/v10";

import type { InteractionResponse } from "./types";

export interface InteractionHandlingOptions {
  delay: number;
  ephemeral: boolean;
  reportError: (error: unknown) => void;
}

export interface RouterOptions {
  /** Must be below Discord's 3-second initial response deadline. */
  autoDeferAfterMs?: number;
  /** Privacy of automatic deferred messages (default: true). */
  autoDeferEphemeral?: boolean;
  onError?: (error: unknown, interaction: APIInteraction) => void;
}

export interface InteractionDispatch {
  response: Promise<InteractionResponse>;
  /** Pass to the host's waitUntil to keep deferred work alive on serverless runtimes. */
  completion: Promise<void>;
}

export interface InteractionTransport {
  handle(interaction: APIInteraction): Promise<void>;
}

export interface InteractionEndpoint extends InteractionTransport {
  dispatch(interaction: APIInteraction): InteractionDispatch;
}
