import {
  type APIMessageComponentInteraction,
  InteractionResponseType,
} from "discord-api-types/v10";

import type { ModalData } from "../../components/create-modal";
import type { CustomIdParams } from "../../components/custom-id";
import type { DiscordREST } from "../../rest/types";
import type { EditMessageData, Respond } from "../types";
import { InteractionContext } from "./interaction";

/**
 * Context passed to `app.component()` handlers for button clicks and select
 * menu selections. Provides `c.params`, `c.customId`, `c.values`, `c.update()`,
 * `c.deferUpdate()`, `c.showModal()`, and everything on
 * {@link InteractionContext}.
 *
 * @example
 * ```ts
 * app.component("approve:{id}", (c) => c.update(`Approved ${c.params.id}`));
 * ```
 *
 * @see [Quick start](https://discord0.babyak.dev/start/quick-start/)
 */
export class ComponentContext<
  Params extends CustomIdParams = Record<never, never>,
> extends InteractionContext<APIMessageComponentInteraction> {
  constructor(
    interaction: APIMessageComponentInteraction,
    rest: DiscordREST,
    respond: Respond,
    /** Parameters parsed from the matched custom ID template. */
    readonly params: Params = {} as Params,
  ) {
    super(interaction, rest, respond);
  }

  /** The clicked component's full custom ID. */
  get customId(): string {
    return this.interaction.data.custom_id;
  }
  /** The selected values of a select menu, or `[]` for a button. */
  get values(): readonly string[] {
    return "values" in this.interaction.data
      ? this.interaction.data.values
      : [];
  }

  /** Edits the message the component is on, as the initial response. */
  update(data: string | EditMessageData): Promise<void> {
    return this.acknowledge(
      {
        type: InteractionResponseType.UpdateMessage,
        data: typeof data === "string" ? { content: data } : data,
      },
      "updated",
    );
  }
  /**
   * Acknowledges the interaction without a new message, to edit the
   * component's message later with `c.editReply()`.
   */
  deferUpdate(): Promise<void> {
    return this.acknowledge(
      { type: InteractionResponseType.DeferredMessageUpdate },
      "updated",
    );
  }
  /** Opens a modal as the initial response. */
  showModal(data: ModalData): Promise<void> {
    return this.acknowledge(
      { type: InteractionResponseType.Modal, data },
      "modal",
    );
  }
}
