import {
  type APIModalSubmitInteraction,
  ComponentType,
  InteractionResponseType,
} from "discord-api-types/v10";

import type { CustomIdParams } from "../../components/custom-id";
import { Discord0Error } from "../../errors";
import type { DiscordREST } from "../../rest/types";
import type { EditMessageData, Respond } from "../types";
import { InteractionContext } from "./interaction";

/**
 * Context passed to `app.modal()` handlers when a user submits a modal. Read
 * submitted text inputs with `c.text(customId)`, and reply with `c.reply()`
 * or edit the message the modal was opened from with `c.update()`.
 *
 * @example
 * ```ts
 * app.modal("feedback", (c) =>
 *   c.replyEphemeral(`Received: ${c.text("subject")}`),
 * );
 * ```
 *
 * @see [Modals in Discord's documentation](https://discord.com/developers/docs/interactions/receiving-and-responding#interaction-response-object-modal)
 */
export class ModalContext<
  Params extends CustomIdParams = Record<never, never>,
> extends InteractionContext<APIModalSubmitInteraction> {
  constructor(
    interaction: APIModalSubmitInteraction,
    rest: DiscordREST,
    respond: Respond,
    /** Parameters parsed from the matched custom ID template. */
    readonly params: Params = {} as Params,
  ) {
    super(interaction, rest, respond);
  }

  /** The submitted modal's full custom ID. */
  get customId(): string {
    return this.interaction.data.custom_id;
  }

  /**
   * The submitted value of the text input with `customId`, or `undefined`
   * when the modal has none. Reads text inputs in labels and in action rows.
   */
  text(customId: string): string | undefined {
    for (const component of this.interaction.data.components) {
      if (component.type === ComponentType.ActionRow) {
        for (const field of component.components) {
          if (
            field.type === ComponentType.TextInput &&
            field.custom_id === customId
          )
            return field.value;
        }
      } else if (component.type === ComponentType.Label) {
        const field = component.component;
        if (
          field.type === ComponentType.TextInput &&
          field.custom_id === customId
        )
          return field.value;
      }
    }
    return undefined;
  }

  /**
   * Edits the message the modal was opened from, as the initial response.
   * Throws `MODAL_WITHOUT_MESSAGE` when a command opened the modal.
   */
  update(data: string | EditMessageData): Promise<void> {
    if (!this.interaction.message)
      throw new Discord0Error(
        "MODAL_WITHOUT_MESSAGE",
        "update(): this modal was not opened from a message",
      );
    return this.acknowledge(
      {
        type: InteractionResponseType.UpdateMessage,
        data: typeof data === "string" ? { content: data } : data,
      },
      "updated",
    );
  }
  /**
   * Acknowledges the submission without a new message, to edit the source
   * message later with `c.editReply()`. Throws `MODAL_WITHOUT_MESSAGE` when a
   * command opened the modal.
   */
  deferUpdate(): Promise<void> {
    if (!this.interaction.message)
      throw new Discord0Error(
        "MODAL_WITHOUT_MESSAGE",
        "deferUpdate(): this modal was not opened from a message",
      );
    return this.acknowledge(
      { type: InteractionResponseType.DeferredMessageUpdate },
      "updated",
    );
  }
}
