import {
  createMessage,
  type CreateMessageData,
  type DiscordWebhook,
  executeWebhook,
  type ExecuteWebhookData,
} from "../rest/messages";
import type { DiscordREST } from "../rest/types";
import type { EventBody, EventData } from "./types";

/**
 * What an event handler receives: the event's type and data, and a few ways to
 * post to Discord. Discord has already been answered `204` by the time it runs.
 */
export class EventContext<Type extends string = string> {
  readonly #rest: () => DiscordREST;

  constructor(
    /** The signed event, as Discord sent it. */
    readonly event: EventBody<Type>,
    /** The ID of the app the event is for. */
    readonly applicationId: string,
    rest: () => DiscordREST,
  ) {
    this.#rest = rest;
  }

  /** The event type, such as `APPLICATION_AUTHORIZED`. */
  get type(): Type {
    return this.event.type;
  }

  /** The event's data; its shape depends on the type. */
  get data(): EventData<Type> {
    return this.event.data;
  }

  /** When the event occurred. */
  get timestamp(): Date {
    return new Date(this.event.timestamp);
  }

  /** Posts a message to a channel as the bot, and returns it. */
  send(channelId: string, data: string | CreateMessageData) {
    return createMessage(this.#rest(), channelId, data);
  }

  /**
   * Posts a message through a Discord webhook, by its URL or `{ id, token }`,
   * and returns it. Webhooks need no bot token.
   */
  executeWebhook(webhook: DiscordWebhook, data: string | ExecuteWebhookData) {
    return executeWebhook(this.#rest(), webhook, data);
  }
}
