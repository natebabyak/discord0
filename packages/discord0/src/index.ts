/**
 * A router for Discord HTTP interactions, scheduled tasks, outside-API
 * webhooks, and Discord webhook events. Register handlers on `new Discord()`
 * and default-export the app for a deployment adapter.
 *
 * @example
 * ```ts
 * import { Discord } from "discord0";
 *
 * const app = new Discord();
 * app.command("ping", "Replies with Pong!", () => "Pong!");
 * export default app;
 * ```
 *
 * @see [discord0 documentation](https://discord0.babyak.dev/)
 * @packageDocumentation
 */
export {
  Discord,
  type AfterHandleHandler,
  type AutocompleteHandler,
  type BeforeHandleHandler,
  type DiscordOptions,
  type ErrorHandler,
  type Handler,
} from "./discord";
export {
  applyHostDefaults,
  type HostConfigurable,
  type HostDefaults,
} from "./http/host-defaults";
export type { AppExecutionContext, FetchApplication } from "./http/types";
export type { InteractionMessages } from "./interactions/messages";
export type { InferOptions } from "./commands/infer-options";
export type {
  CommandConfig,
  CommandData,
  CommandOption,
  ContextMenuConfig,
  LocaleKey,
  LocalizationMap,
  RouteConfig,
} from "./commands/types";
export { ValidationError } from "./commands/validation-error";
export {
  Discord0Error,
  errorCatalog,
  type Discord0ErrorOptions,
  type ErrorArea,
  type ErrorCode,
  type ErrorInfo,
} from "./errors";
export type { DiscordREST } from "./rest/types";
export { DiscordAPIError } from "./rest/discord-api-error";
export { createModal, type ModalData } from "./components/create-modal";
export {
  createCustomId,
  CustomId,
  type CustomIdParams,
  type InferCustomIdParams,
} from "./components/custom-id";
export * from "./components/message-components";
export { AutocompleteContext } from "./interactions/contexts/autocomplete";
export { CommandContext } from "./interactions/contexts/command";
export { ComponentContext } from "./interactions/contexts/component";
export { InteractionContext } from "./interactions/contexts/interaction";
export { ModalContext } from "./interactions/contexts/modal";
export { InteractionAlreadyRepliedError } from "./interactions/interaction-already-replied-error";
export type { InteractionDispatch } from "./interactions/router-types";
export type {
  AutocompleteChoices,
  EditMessageData,
  InteractionResponse,
  MessageData,
} from "./interactions/types";
export {
  ApplicationCommandOptionType,
  ApplicationCommandType,
  ButtonStyle,
  ComponentType,
  InteractionResponseType,
  InteractionType,
  MessageFlags,
  SeparatorSpacingSize,
} from "discord-api-types/v10";
export type { APIInteraction } from "discord-api-types/v10";
export { TaskContext, type CreateMessageData } from "./tasks/context";
export type {
  RunTaskOptions,
  TaskApplication,
  TaskConfig,
  TaskData,
  TaskHandler,
} from "./tasks/types";
export { EventContext } from "./events/context";
export type {
  DiscordEvent,
  EventBody,
  EventData,
  EventDataMap,
  EventHandler,
  EventsData,
  EventType,
} from "./events/types";
export { WebhookContext, WebhookRequest } from "./webhooks/context";
export { verifyHmac, type HmacOptions } from "./webhooks/verify-hmac";
export type {
  WebhookConfig,
  WebhookData,
  WebhookHandler,
  WebhookOptions,
  WebhookVerifier,
} from "./webhooks/types";
export type { DiscordWebhook, ExecuteWebhookData } from "./rest/messages";
export {
  MemoryRateLimitStore,
  type RateLimitAttempt,
  type RateLimitBucket,
  type RateLimitGrant,
  type RateLimitObservation,
  type RateLimitReservation,
  type RateLimitTarget,
  type RateLimitStore,
} from "./rest/rate-limits/store";
export { defineConfig, type Discord0Config, type SyncScope } from "./config";
export {
  buildDeployment,
  deploymentEndpoint,
  deploymentHint,
  type Adapter,
  type AdapterTasks,
  type DeploymentProject,
  type HostedAdapter,
  type SelfHostedAdapter,
} from "./deploy";
