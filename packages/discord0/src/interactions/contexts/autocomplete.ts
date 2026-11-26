import {
  type APIApplicationCommandAutocompleteInteraction,
  type APIApplicationCommandInteractionDataOption,
  InteractionResponseType,
} from "discord-api-types/v10";

import { Discord0Error } from "../../errors";
import { InteractionAlreadyRepliedError } from "../interaction-already-replied-error";
import type { AutocompleteChoices, Respond } from "../types";

type Focused = { name: string; value: string | number };

function findFocused(
  options: readonly APIApplicationCommandInteractionDataOption[] = [],
): Focused | undefined {
  for (const option of options) {
    if ("focused" in option && option.focused)
      return { name: option.name, value: option.value };
    if ("options" in option && option.options) {
      const nested = findFocused(option.options);
      if (nested) return nested;
    }
  }
  return undefined;
}

/**
 * Context passed to `app.autocomplete()` handlers. Read `c.focused` for the
 * option being typed, then return choices or call `c.choices()`.
 *
 * @example
 * ```ts
 * app.autocomplete("docs", (c) => [
 *   { name: `Search "${c.focused?.value ?? ""}"`, value: "search" },
 * ]);
 * ```
 *
 * @see [Autocomplete in Discord's documentation](https://discord.com/developers/docs/interactions/application-commands#autocomplete)
 */
export class AutocompleteContext {
  #acknowledged = false;
  constructor(
    readonly interaction: APIApplicationCommandAutocompleteInteraction,
    private readonly respond: Respond,
  ) {}
  /** Whether choices were sent. */
  get acknowledged(): boolean {
    return this.#acknowledged;
  }
  /** The option the user is typing into, with its partial value. */
  get focused(): Focused | undefined {
    return findFocused(this.interaction.data.options);
  }
  /**
   * Sends up to 25 choices, whose values must be all strings or all finite
   * numbers. Throws `INVALID_AUTOCOMPLETE_CHOICES` otherwise, and
   * {@link InteractionAlreadyRepliedError} on a second call.
   */
  async choices(choices: AutocompleteChoices): Promise<void> {
    if (this.#acknowledged) throw new InteractionAlreadyRepliedError();
    if (choices.length > 25)
      throw new Discord0Error(
        "INVALID_AUTOCOMPLETE_CHOICES",
        `Autocomplete supports at most 25 choices, but got ${choices.length}`,
      );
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
        throw new Discord0Error(
          "INVALID_AUTOCOMPLETE_CHOICES",
          "Autocomplete choices must have one value type: all strings or all finite numbers",
        );
    } catch (error) {
      this.#acknowledged = false;
      throw error;
    }
  }
}
