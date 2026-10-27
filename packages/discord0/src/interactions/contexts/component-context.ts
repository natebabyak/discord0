import {
  type APIMessageComponentInteraction,
  InteractionResponseType,
} from "discord-api-types/v10";

import type { ModalData } from "../../components/create-modal";
import type { EditMessageData } from "../types";
import { InteractionContext } from "./interaction-context";

export class ComponentInteractionContext extends InteractionContext<APIMessageComponentInteraction> {
  get customId(): string {
    return this.interaction.data.custom_id;
  }
  get values(): readonly string[] {
    return "values" in this.interaction.data
      ? this.interaction.data.values
      : [];
  }

  update(data: string | EditMessageData): Promise<void> {
    return this.acknowledge(
      {
        type: InteractionResponseType.UpdateMessage,
        data: typeof data === "string" ? { content: data } : data,
      },
      "updated",
    );
  }
  deferUpdate(): Promise<void> {
    return this.acknowledge(
      { type: InteractionResponseType.DeferredMessageUpdate },
      "updated",
    );
  }
  showModal(data: ModalData): Promise<void> {
    return this.acknowledge(
      { type: InteractionResponseType.Modal, data },
      "modal",
    );
  }
}
