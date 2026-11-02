import {
  type APIApplicationCommandInteraction,
  type APIChatInputApplicationCommandInteraction,
  InteractionResponseType,
} from "discord-api-types/v10";

import type { ModalData } from "../../components/create-modal";
import { InteractionContext } from "./interaction-context";

export class CommandInteractionContext<
  I extends APIApplicationCommandInteraction =
    APIChatInputApplicationCommandInteraction,
> extends InteractionContext<I> {
  showModal(data: ModalData): Promise<void> {
    return this.acknowledge(
      { type: InteractionResponseType.Modal, data },
      "modal",
    );
  }
}
