import {
  type APIApplicationCommandAutocompleteInteraction,
  InteractionResponseType,
} from "discord-api-types/v10";

import type { DiscordREST } from "../../rest/types";
import { InteractionAlreadyRepliedError } from "../interaction-already-replied-error";
import type { AutocompleteChoices, Respond } from "../types";

export class AutocompleteContext {
  #acknowledged = false;
  constructor(
    readonly interaction: APIApplicationCommandAutocompleteInteraction,
    readonly rest: DiscordREST,
    private readonly respond: Respond,
  ) {}
  get acknowledged(): boolean {
    return this.#acknowledged;
  }
  async choices(choices: AutocompleteChoices): Promise<void> {
    if (this.#acknowledged) throw new InteractionAlreadyRepliedError();
    if (choices.length > 25)
      throw new RangeError("Autocomplete supports at most 25 choices");
    this.#acknowledged = true;
    try {
      if (
        choices.every(
          (choice): choice is { name: string; value: string } =>
            typeof choice.value === "string",
        )
      ) {
        await this.respond({
          type: InteractionResponseType.ApplicationCommandAutocompleteResult,
          data: { choices },
        });
      } else if (
        choices.every(
          (choice): choice is { name: string; value: number } =>
            typeof choice.value === "number" && Number.isFinite(choice.value),
        )
      ) {
        await this.respond({
          type: InteractionResponseType.ApplicationCommandAutocompleteResult,
          data: { choices },
        });
      } else
        throw new TypeError("Autocomplete choices must have one value type");
    } catch (error) {
      this.#acknowledged = false;
      throw error;
    }
  }
}
