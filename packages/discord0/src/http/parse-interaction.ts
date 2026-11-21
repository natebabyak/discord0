import { type APIInteraction, InteractionType } from "discord-api-types/v10";

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validOptions(value: unknown, depth = 0): boolean {
  if (value === undefined) return true;
  if (!Array.isArray(value) || depth > 2) return false;
  return value.every((option: unknown) => {
    if (
      !record(option) ||
      typeof option.name !== "string" ||
      typeof option.type !== "number"
    )
      return false;
    if (option.type === 1 || option.type === 2)
      return validOptions(option.options, depth + 1);
    return (
      option.type >= 3 &&
      option.type <= 11 &&
      (typeof option.value === "string" ||
        typeof option.value === "number" ||
        typeof option.value === "boolean")
    );
  });
}

/** Validate the envelope and fields used in dispatch before accepting signed JSON. */
export function parseInteraction(value: unknown): APIInteraction | undefined {
  if (
    !record(value) ||
    typeof value.type !== "number" ||
    !Number.isInteger(value.type) ||
    value.type < 1 ||
    value.type > 5
  )
    return undefined;
  if (value.type === InteractionType.Ping) {
    // Pings have no data and only require a pong; no REST callback is sent.
    return value as unknown as APIInteraction;
  }
  if (
    typeof value.id !== "string" ||
    typeof value.application_id !== "string" ||
    typeof value.token !== "string" ||
    value.version !== 1 ||
    !record(value.data)
  )
    return undefined;
  if (
    !/^\d+$/.test(value.id) ||
    !/^\d+$/.test(value.application_id) ||
    !value.token
  )
    return undefined;
  const data = value.data;
  if (
    value.type === InteractionType.ApplicationCommand ||
    value.type === InteractionType.ApplicationCommandAutocomplete
  ) {
    if (
      typeof data.name !== "string" ||
      typeof data.type !== "number" ||
      !validOptions(data.options)
    )
      return undefined;
  } else {
    if (typeof data.custom_id !== "string") return undefined;
    if (
      value.type === InteractionType.MessageComponent &&
      (typeof data.component_type !== "number" ||
        (data.values !== undefined &&
          (!Array.isArray(data.values) ||
            !data.values.every((entry: unknown) => typeof entry === "string"))))
    )
      return undefined;
    if (
      value.type === InteractionType.ModalSubmit &&
      (!Array.isArray(data.components) ||
        !data.components.every((entry: unknown) => {
          if (!record(entry)) return false;
          if (entry.type === 1)
            return (
              Array.isArray(entry.components) &&
              entry.components.every(
                (field: unknown) =>
                  record(field) &&
                  typeof field.custom_id === "string" &&
                  typeof field.value === "string",
              )
            );
          return (
            entry.type === 10 || (entry.type === 18 && record(entry.component))
          );
        }))
    )
      return undefined;
  }
  // Discord signs the payload; retain its full official API type and additive fields.
  return value as unknown as APIInteraction;
}
