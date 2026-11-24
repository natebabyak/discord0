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
 * submitted text inputs with `c.text(customId)` and reply or update the source
 * message with `c.reply()` or `c.update()`.
 *
 * @example
 * ```ts
 * app.modal("feedback", (c) =>
 *   c.replyEphemeral(`Received: ${c.text("subject")}`),
 * );
 * ```
 *
 * @see [Discord0 documentation](https://discord0.babyak.dev/)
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

  get customId(): string {
    return this.interaction.data.custom_id;
  }

  /** Supports both legacy action rows and current label-based text inputs. */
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
