import type { StandardSchemaV1 } from "@standard-schema/spec";
import { ApplicationCommandOptionType } from "discord-api-types/v10";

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

export type CommandInput<
  Options extends readonly CommandOption[],
  Schema extends StandardSchemaV1 | undefined,
> = Schema extends StandardSchemaV1
  ? StandardSchemaV1.InferOutput<Schema>
  : InferOptions<Options>;
