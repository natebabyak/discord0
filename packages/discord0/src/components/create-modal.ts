import { Discord0Error } from "../errors";
import type { components } from "../generated/discord-api";

/**
 * Modal payload passed to {@link createModal} and `c.showModal()`.
 *
 * @see [Modals in Discord's documentation](https://discord.com/developers/docs/interactions/receiving-and-responding#interaction-response-object-modal)
 */
export type ModalData =
  components["schemas"]["ModalInteractionCallbackRequestData"];

/**
 * Checks a Discord modal payload and returns a copy for `c.showModal()`.
 * Throws `INVALID_COMPONENT` unless `custom_id` has 1 to 100 characters,
 * `title` has 1 to 45, and there are 1 to 5 components.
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
 * @see [Modals in Discord's documentation](https://discord.com/developers/docs/interactions/receiving-and-responding#interaction-response-object-modal)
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
