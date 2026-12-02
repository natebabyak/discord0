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
 * Context passed to `app.event()` handlers for Discord HTTP webhook events.
 * Provides `c.type`, typed `c.data`, `c.timestamp`, `c.send()`, and
 * `c.executeWebhook()`. Over HTTP, discord0 has already answered Discord with
 * `204` when the handler runs.
 *
 * @example
 * ```ts
 * app.event("APPLICATION_AUTHORIZED", (c) =>
 *   c.send(logChannelId, `${c.data.user.username} installed the app!`),
 * );
 * ```
 *
 * @see [The event context](https://discord0.babyak.dev/guides/events/#the-event-context)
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

  /** The app's typed, rate-limited Discord REST client for this invocation. */
  get rest(): DiscordREST {
    return this.#rest();
  }

  /** Posts a message to a channel as the bot, and returns it. */
  send(channelId: string, data: string | CreateMessageData) {
    return createMessage(this.rest, channelId, data);
  }

  /**
   * Posts a message through a Discord webhook, by its URL or `{ id, token }`,
   * and returns it. Webhooks need no bot token.
   */
  executeWebhook(webhook: DiscordWebhook, data: string | ExecuteWebhookData) {
    return executeWebhook(this.rest, webhook, data);
  }
}
