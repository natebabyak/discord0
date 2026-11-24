import { Discord0Error } from "../errors";
import type { components } from "../generated/discord-api";

/**
 * Modal payload passed to {@link createModal} and `c.showModal()`.
 *
 * @see [Discord0 documentation](https://discord0.babyak.dev/)
 */
export type ModalData =
  components["schemas"]["ModalInteractionCallbackRequestData"];

/**
 * Validates and clones a Discord modal payload (1–100 char `custom_id`,
 * 1–45 char `title`, 1–5 components) for `c.showModal()`.
 *
 * @example
 * ```ts
 * import { ComponentType, createModal } from "discord0";
 *
 * app.command("feedback", "Send feedback", (c) =>
 *   c.showModal(
 *     createModal({
 *       custom_id: "feedback",
 *       title: "Feedback",
 *       components: [
 *         {
 *           type: ComponentType.Label,
 *           label: "Message",
 *           component: { type: ComponentType.TextInput, custom_id: "body", style: 2 },
 *         },
 *       ],
 *     }),
 *   ),
 * );
 * ```
 *
 * @see [Discord0 documentation](https://discord0.babyak.dev/)
 */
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
