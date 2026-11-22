import type {
  APIEntitlement,
  APIWebhookEventApplicationAuthorizedData,
  APIWebhookEventApplicationDeauthorizedData,
} from "discord-api-types/v10";

import type { EventContext } from "./context";

type Awaitable<T> = T | Promise<T>;

/** The `data` of each webhook event type, by its `event.type`. */
export interface EventDataMap {
  APPLICATION_AUTHORIZED: APIWebhookEventApplicationAuthorizedData;
  APPLICATION_DEAUTHORIZED: APIWebhookEventApplicationDeauthorizedData;
  ENTITLEMENT_CREATE: APIEntitlement;
  ENTITLEMENT_UPDATE: APIEntitlement;
  ENTITLEMENT_DELETE: APIEntitlement;
  QUEST_USER_ENROLLMENT: undefined;
}

/**
 * A webhook event type, such as `APPLICATION_AUTHORIZED`. Types without typed
 * data, such as `LOBBY_MESSAGE_CREATE`, are accepted with `unknown` data.
 */
export type EventType = keyof EventDataMap | (string & {});

/** The `data` a handler for `Type` receives. */
export type EventData<Type extends string> = Type extends keyof EventDataMap
  ? EventDataMap[Type]
  : unknown;

/** The `event` object of a signed webhook event, as Discord sends it. */
export interface EventBody<Type extends string = string> {
  type: Type;
  /** When the event occurred, in ISO 8601. */
  timestamp: string;
  data: EventData<Type>;
}

/**
 * A signed webhook event request body. Type `0` is Discord's PING, sent when
 * the Webhook Events URL is saved; type `1` carries an `event`.
 */
export interface DiscordEvent<Type extends string = string> {
  version: 1;
  application_id: string;
  type: 0 | 1;
  event?: EventBody<Type>;
}

/** The events endpoint, as `discord0 deploy` reads it from `app.events`. */
export interface EventsData {
  /** The Webhook Events URL path, such as `/events`. */
  readonly path: string;
  /** The event types with handlers, to enable in the Developer Portal. */
  readonly types: readonly string[];
}

/** The return value is ignored; a thrown error or rejection is logged. */
export type EventHandler<Type extends string = string> = (
  c: EventContext<Type>,
) => Awaitable<unknown>;
