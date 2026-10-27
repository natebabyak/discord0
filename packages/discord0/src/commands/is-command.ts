import type { CommandDefinition } from "./types";

export function isCommand(value: unknown): value is CommandDefinition {
  return (
    typeof value === "object" &&
    value !== null &&
    "kind" in value &&
    value.kind === "command" &&
    "execute" in value &&
    typeof value.execute === "function" &&
    "data" in value &&
    typeof value.data === "object" &&
    value.data !== null
  );
}
