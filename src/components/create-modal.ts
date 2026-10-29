import type { components } from "../generated/discord-api";

export type ModalData =
  components["schemas"]["ModalInteractionCallbackRequestData"];

export function createModal(data: ModalData): ModalData {
  if (!data.custom_id.length || data.custom_id.length > 100)
    throw new RangeError("Modal custom_id must contain 1–100 characters");
  if (!data.title.length || data.title.length > 45)
    throw new RangeError("Modal title must contain 1–45 characters");
  if (!data.components.length || data.components.length > 5)
    throw new RangeError("Modals require 1–5 components");
  return structuredClone(data);
}
