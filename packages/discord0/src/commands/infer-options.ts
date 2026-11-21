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

/** Option values a handler receives, inferred from `as const`-style definitions. */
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
