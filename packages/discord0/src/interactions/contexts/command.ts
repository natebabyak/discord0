import {
  type APIApplicationCommandInteraction,
  type APIChatInputApplicationCommandInteraction,
  InteractionResponseType,
} from "discord-api-types/v10";

import type { ModalData } from "../../components/create-modal";
import type { DiscordREST } from "../../rest/types";
import type { Respond } from "../types";
import { InteractionContext } from "./interaction";

export class CommandContext<
  Options = Record<string, unknown>,
  I extends APIApplicationCommandInteraction =
    APIChatInputApplicationCommandInteraction,
> extends InteractionContext<I> {
  #options: Options | (() => Options);

  constructor(
    interaction: I,
    rest: DiscordREST,
    respond: Respond,
    options: Options | (() => Options) = {} as Options,
  ) {
    super(interaction, rest, respond);
    this.#options = options;
  }

  /** Option values, typed from the command's option definitions. */
  get options(): Options {
    if (typeof this.#options === "function")
      this.#options = (this.#options as () => Options)();
    return this.#options;
  }

  showModal(data: ModalData): Promise<void> {
    return this.acknowledge(
      { type: InteractionResponseType.Modal, data },
      "modal",
    );
  }
}
