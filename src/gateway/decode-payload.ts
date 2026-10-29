import type { GatewayReceivePayload } from "discord-api-types/v10";

import { GatewayError } from "./gateway-error";

export function decodeGatewayPayload(
  data: unknown,
): GatewayReceivePayload | undefined {
  if (typeof data !== "string") return undefined;
  const decoded: unknown = JSON.parse(data);
  if (
    typeof decoded !== "object" ||
    decoded === null ||
    !("op" in decoded) ||
    typeof decoded.op !== "number"
  )
    throw new GatewayError("Invalid Gateway payload");
  // The TLS Gateway supplies Discord's discriminated payload union.
  return decoded as GatewayReceivePayload;
}
