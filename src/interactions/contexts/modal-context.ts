import {
  type APIModalSubmitInteraction,
  ComponentType,
  InteractionResponseType,
} from "discord-api-types/v10";

import type { CustomIdParams } from "../../components/custom-id";
import type { DiscordREST } from "../../rest/types";
import type { EditMessageData, Respond } from "../types";
import { InteractionContext } from "./interaction-context";

export class ModalInteractionContext<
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
      throw new Error("This modal was not opened from a message");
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
      throw new Error("This modal was not opened from a message");
    return this.acknowledge(
      { type: InteractionResponseType.DeferredMessageUpdate },
      "updated",
    );
  }
}
