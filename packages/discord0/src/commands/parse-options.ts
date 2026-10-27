import {
  type APIApplicationCommandInteractionDataOption,
  ApplicationCommandOptionType,
} from "discord-api-types/v10";

import { ValidationError } from "../validation/validation-error";
import type { CommandOption } from "./types";

export function parseOptions(
  definitions: readonly CommandOption[],
  received: readonly APIApplicationCommandInteractionDataOption[],
): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  for (const option of received) {
    const definition = definitions.find(
      (candidate) => candidate.name === option.name,
    );
    if (!definition || definition.type !== option.type)
      throw new ValidationError([
        { message: `Unexpected option: ${option.name}` },
      ]);
    if (Object.hasOwn(output, option.name))
      throw new ValidationError([
        { message: `Duplicate option: ${option.name}` },
      ]);
    if (
      (option.type === ApplicationCommandOptionType.Subcommand ||
        option.type === ApplicationCommandOptionType.SubcommandGroup) &&
      (definition.type === ApplicationCommandOptionType.Subcommand ||
        definition.type === ApplicationCommandOptionType.SubcommandGroup)
    ) {
      output[option.name] = parseOptions(
        definition.options ?? [],
        option.options ?? [],
      );
    } else if ("value" in option) {
      const value = option.value;
      const expected =
        option.type === ApplicationCommandOptionType.Boolean
          ? "boolean"
          : option.type === ApplicationCommandOptionType.Integer ||
              option.type === ApplicationCommandOptionType.Number
            ? "number"
            : "string";
      if (
        typeof value !== expected ||
        (typeof value === "number" &&
          (!Number.isFinite(value) ||
            (option.type === ApplicationCommandOptionType.Integer &&
              !Number.isInteger(value))))
      ) {
        throw new ValidationError([
          { message: `Invalid option: ${option.name}` },
        ]);
      }
      if (
        "choices" in definition &&
        definition.choices?.length &&
        !definition.choices.some((choice) => choice.value === value)
      ) {
        throw new ValidationError([
          { message: `Invalid choice: ${option.name}` },
        ]);
      }
      output[option.name] = value;
    } else
      throw new ValidationError([
        { message: `Invalid option: ${option.name}` },
      ]);
  }
  for (const definition of definitions) {
    if (
      "required" in definition &&
      definition.required &&
      !Object.hasOwn(output, definition.name)
    ) {
      throw new ValidationError([
        { message: `Missing option: ${definition.name}` },
      ]);
    }
  }
  return output;
}
