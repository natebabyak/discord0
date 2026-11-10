import type {
  APIApplicationCommandInteraction,
  APIMessageComponentInteraction,
  APIModalSubmitInteraction,
} from "discord-api-types/v10";

import type { components, operations } from "../generated/discord-api";

export type InteractionResponse =
  operations["create_interaction_response"]["requestBody"]["content"]["application/json"];
export type MessageData =
  components["schemas"]["IncomingWebhookInteractionRequest"];
export type EditMessageData =
  components["schemas"]["IncomingWebhookUpdateRequestPartial"];
export type AutocompleteChoices =
  | { name: string; value: string }[]
  | { name: string; value: number }[];
export type MessageInteraction =
  | APIApplicationCommandInteraction
  | APIMessageComponentInteraction
  | APIModalSubmitInteraction;
export type ResponseState =
  | "pending"
  | "sending"
  | "deferred"
  | "replied"
  | "modal"
  | "updated";
export type Respond = (response: InteractionResponse) => Promise<void>;
