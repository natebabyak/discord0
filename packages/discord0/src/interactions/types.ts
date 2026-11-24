import type {
  APIApplicationCommandInteraction,
  APIMessageComponentInteraction,
  APIModalSubmitInteraction,
} from "discord-api-types/v10";

import type { components, operations } from "../generated/discord-api";

/** Raw Discord interaction callback payload sent in the HTTP response. @see [Deferred work](https://discord0.babyak.dev/guides/deferred-work/) */
export type InteractionResponse =
  operations["create_interaction_response"]["requestBody"]["content"]["application/json"];
/** Message payload accepted by `c.reply()`, `c.replyEphemeral()`, `c.followUp()`, or returned from a handler. @see [Quick start](https://discord0.babyak.dev/start/quick-start/) */
export type MessageData =
  components["schemas"]["IncomingWebhookInteractionRequest"];
/** Message edit payload accepted by `c.editReply()` and `c.update()`. @see [Deferred work](https://discord0.babyak.dev/guides/deferred-work/) */
export type EditMessageData =
  components["schemas"]["IncomingWebhookUpdateRequestPartial"];
/** Up to 25 `{ name, value }` choices returned from an `app.autocomplete()` handler. @see [Quick start](https://discord0.babyak.dev/start/quick-start/) */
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
