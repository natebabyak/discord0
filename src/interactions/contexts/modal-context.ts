import {
  type APIModalSubmitInteraction,
  ComponentType,
  InteractionResponseType,
} from "discord-api-types/v10";

import type { EditMessageData } from "../types";
import { InteractionContext } from "./interaction-context";

export class ModalInteractionContext extends InteractionContext<APIModalSubmitInteraction> {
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
