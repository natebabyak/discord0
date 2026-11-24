import type { ApplicationCommandOptionType } from "discord-api-types/v10";

import type { CommandOption } from "./types";

type OptionValue<Option extends CommandOption> = Option["type"] extends
  | ApplicationCommandOptionType.Subcommand
  | ApplicationCommandOptionType.SubcommandGroup
  ? Option extends { options: infer Nested }
    ? InferOptions<Extract<NonNullable<Nested>, readonly CommandOption[]>>
    : Record<never, never>
  : Option extends { choices: readonly { value: infer Choice }[] }
    ? Choice
    : Option["type"] extends
          | ApplicationCommandOptionType.Integer
          | ApplicationCommandOptionType.Number
      ? number
      : Option["type"] extends ApplicationCommandOptionType.Boolean
        ? boolean
        : string;

/**
 * Infers the typed `c.options` object for a slash command handler from a
 * `const` array of {@link CommandOption} definitions.
 *
 * @example
 * ```ts
 * import { ApplicationCommandOptionType, type InferOptions } from "discord0";
 *
 * const options = [
 *   { type: ApplicationCommandOptionType.Integer, name: "sides", description: "Sides", required: true },
 * ] as const;
 *
 * type RollOptions = InferOptions<typeof options>; // { sides: number }
 * ```
 *
 * @see [Quick start](https://discord0.babyak.dev/start/quick-start/)
 */
export type InferOptions<Options extends readonly CommandOption[]> = {
  [
    Option in Options[number] as Option extends { required: true }
      ? Option["name"]
      : never
  ]: OptionValue<Option>;
} & {
  [
    Option in Options[number] as Option extends { required: true }
      ? never
      : Option["name"]
  ]?: OptionValue<Option>;
};
