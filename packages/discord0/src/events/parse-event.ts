import type { EventBody } from "./types";

/** A webhook event request body: a PING, or an event to route. */
export type EventPayload =
  | { type: 0; applicationId: string }
  | { type: 1; applicationId: string; event: EventBody };

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Types whose data is an object, and the fields dispatch relies on. */
const userEvents = new Set([
  "APPLICATION_AUTHORIZED",
  "APPLICATION_DEAUTHORIZED",
]);
const entitlementEvents = new Set([
  "ENTITLEMENT_CREATE",
  "ENTITLEMENT_UPDATE",
  "ENTITLEMENT_DELETE",
]);

/**
 * Validate a signed webhook event body. Its envelope differs from an
 * interaction's, whose type `1` is also a PING, so it has its own check.
 */
export function parseEvent(value: unknown): EventPayload | undefined {
  if (
    !record(value) ||
    value.version !== 1 ||
    typeof value.application_id !== "string" ||
    !/^\d+$/.test(value.application_id)
  )
    return undefined;
  const applicationId = value.application_id;
  if (value.type === 0) return { type: 0, applicationId };
  if (value.type !== 1) return undefined;
  const event = value.event;
  if (
    !record(event) ||
    typeof event.type !== "string" ||
    !event.type ||
    typeof event.timestamp !== "string"
  )
    return undefined;
  if (
    userEvents.has(event.type) &&
    !(record(event.data) && record(event.data.user))
  )
    return undefined;
  if (
    entitlementEvents.has(event.type) &&
    !(record(event.data) && typeof event.data.id === "string")
  )
    return undefined;
  // Discord signs the payload; keep its additive fields.
  return { type: 1, applicationId, event: event as unknown as EventBody };
}
