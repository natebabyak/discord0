import { Discord0Error } from "../errors";
import type { components } from "../generated/discord-api";

export type ModalData =
  components["schemas"]["ModalInteractionCallbackRequestData"];

export function createModal(data: ModalData): ModalData {
  if (!data.custom_id.length || data.custom_id.length > 100)
    throw new Discord0Error(
      "INVALID_COMPONENT",
      `Modal custom_id must contain 1–100 characters, but has ${data.custom_id.length}`,
    );
  if (!data.title.length || data.title.length > 45)
    throw new Discord0Error(
      "INVALID_COMPONENT",
      `Modal title must contain 1–45 characters, but has ${data.title.length}`,
    );
  if (!data.components.length || data.components.length > 5)
    throw new Discord0Error(
      "INVALID_COMPONENT",
      `Modals require 1–5 components, but got ${data.components.length}`,
    );
  return structuredClone(data);
}
