import type {
  APIEntitlement,
  APIWebhookEventApplicationAuthorizedData,
  APIWebhookEventApplicationDeauthorizedData,
} from "discord-api-types/v10";

import type { EventContext } from "./context";

type Awaitable<T> = T | Promise<T>;

/**
 * Maps known Discord webhook event names to their typed `event.data` payloads.
 *
 * @see [Discord webhook events](https://discord0.babyak.dev/guides/events/)
 */
export interface EventDataMap {
  APPLICATION_AUTHORIZED: APIWebhookEventApplicationAuthorizedData;
  APPLICATION_DEAUTHORIZED: APIWebhookEventApplicationDeauthorizedData;
  ENTITLEMENT_CREATE: APIEntitlement;
  ENTITLEMENT_UPDATE: APIEntitlement;
  ENTITLEMENT_DELETE: APIEntitlement;
  QUEST_USER_ENROLLMENT: undefined;
}

/**
 * Discord webhook event name accepted by `app.event()`, such as
 * `"APPLICATION_AUTHORIZED"`. Other names of uppercase letters, digits, and
 * underscores are accepted, with `unknown` data.
 *
 * @see [Discord webhook events](https://discord0.babyak.dev/guides/events/)
 */
export type EventType = keyof EventDataMap | (string & {});

/**
 * Typed `c.data` payload for a Discord webhook event {@link EventType}.
 *
 * @see [Discord webhook events](https://discord0.babyak.dev/guides/events/)
 */
export type EventData<Type extends string> = Type extends keyof EventDataMap
  ? EventDataMap[Type]
  : unknown;

/**
 * The `event` object inside a signed Discord webhook event request.
 *
 * @see [Discord webhook events](https://discord0.babyak.dev/guides/events/)
 */
export interface EventBody<Type extends string = string> {
  type: Type;
  /** When the event occurred, in ISO 8601. */
  timestamp: string;
  data: EventData<Type>;
}

/**
 * Body of a signed Discord webhook event request, as passed to
 * `app.dispatchEvent()`. Type `0` is Discord's PING. Type `1` carries an
 * `event`.
 *
 * @see [Discord webhook events](https://discord0.babyak.dev/guides/events/)
 */
export interface DiscordEvent<Type extends string = string> {
  version: 1;
  application_id: string;
  type: 0 | 1;
  event?: EventBody<Type>;
}

/**
 * Events endpoint metadata exposed on `app.events` and read by `discord0 deploy`.
 *
 * @see [Discord webhook events](https://discord0.babyak.dev/guides/events/)
 */
export interface EventsData {
  /** The Webhook Events URL path, such as `/events`. */
  readonly path: string;
  /** The event types with handlers, to enable in the Developer Portal. */
  readonly types: readonly string[];
}

/**
 * Handler registered with `app.event()`. Return values are ignored. Over
 * HTTP, discord0 logs thrown errors. Through `app.dispatchEvent()`, they
 * reject.
 *
 * @see [Discord webhook events](https://discord0.babyak.dev/guides/events/)
 */
export type EventHandler<Type extends string = string> = (
  c: EventContext<Type>,
) => Awaitable<unknown>;
