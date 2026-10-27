import type { StandardSchemaV1 } from "@standard-schema/spec";
import {
  type APIApplicationCommandInteraction,
  type APIApplicationCommandInteractionDataOption,
  ApplicationCommandOptionType,
  ApplicationCommandType,
} from "discord-api-types/v10";

import type {
  AutocompleteContext,
  CommandInteractionContext,
} from "../interactions";
import type { components } from "../schema";
import { validate, ValidationError } from "../validation";

export type CommandOption = NonNullable<
  components["schemas"]["ApplicationCommandCreateRequest"]["options"]
>[number];
export type CommandConfig = Omit<
  components["schemas"]["ApplicationCommandCreateRequest"],
  "options" | "type" | "description"
> & {
  description: string;
  type?: ApplicationCommandType.ChatInput;
};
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

export interface CommandDefinition {
  readonly kind: "command";
  readonly data: components["schemas"]["ApplicationCommandCreateRequest"];
  execute(
    ctx: CommandInteractionContext<APIApplicationCommandInteraction>,
  ): Promise<void>;
  autocomplete?: (ctx: AutocompleteContext) => void | Promise<void>;
}

function parseOptions(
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

/** Immutable builder: schema transformations run before the handler. */
type CommandInput<
  Options extends readonly CommandOption[],
  Schema extends StandardSchemaV1 | undefined,
> = Schema extends StandardSchemaV1
  ? StandardSchemaV1.InferOutput<Schema>
  : InferOptions<Options>;

export class Command<
  Options extends readonly CommandOption[] = [],
  Schema extends StandardSchemaV1 | undefined = undefined,
> {
  private constructor(
    readonly config: CommandConfig,
    readonly optionDefinitions: Options,
    readonly schema: Schema,
    readonly autocompleteHandler?: (
      ctx: AutocompleteContext,
    ) => void | Promise<void>,
  ) {}

  static create(config: CommandConfig): Command {
    return new Command(structuredClone(config), [], undefined);
  }

  options<const Next extends readonly CommandOption[]>(
    options: Next,
  ): Command<Next, Schema> {
    return new Command(
      this.config,
      structuredClone(options),
      this.schema,
      this.autocompleteHandler,
    );
  }

  validator<NextSchema extends StandardSchemaV1>(
    schema: NextSchema,
  ): Command<Options, NextSchema> {
    return new Command(
      this.config,
      this.optionDefinitions,
      schema,
      this.autocompleteHandler,
    );
  }

  autocomplete(
    run: (ctx: AutocompleteContext) => void | Promise<void>,
  ): Command<Options, Schema> {
    return new Command(this.config, this.optionDefinitions, this.schema, run);
  }

  handler(
    run: (args: {
      ctx: CommandInteractionContext;
      input: CommandInput<Options, Schema>;
    }) => void | Promise<void>,
  ): CommandDefinition {
    const data = {
      ...this.config,
      type: ApplicationCommandType.ChatInput,
      options: [...this.optionDefinitions],
    };
    return {
      kind: "command",
      data,
      autocomplete: this.autocompleteHandler,
      execute: async (ctx) => {
        if (ctx.interaction.data.type !== ApplicationCommandType.ChatInput)
          throw new TypeError("Expected a chat input command");
        const parsed = parseOptions(
          this.optionDefinitions,
          ctx.interaction.data.options ?? [],
        );
        // parseOptions checks declared option types, required fields, and choices.
        const input = this.schema
          ? await validate(this.schema, parsed)
          : parsed;
        // The runtime command discriminator and validator establish these generic types.
        await run({
          ctx: ctx as CommandInteractionContext,
          input: input as CommandInput<Options, Schema>,
        });
      },
    };
  }
}

type MenuType = ApplicationCommandType.User | ApplicationCommandType.Message;
export type ContextMenuCommandConfig<Type extends MenuType = MenuType> = Omit<
  components["schemas"]["ApplicationCommandCreateRequest"],
  "type" | "description" | "options"
> & { type: Type; description?: never };
type MenuInteraction<Type extends MenuType> = Extract<
  APIApplicationCommandInteraction,
  { data: { type: Type } }
>;

export class ContextMenuCommand<Type extends MenuType> {
  constructor(readonly config: ContextMenuCommandConfig<Type>) {}

  handler(
    run: (args: {
      ctx: CommandInteractionContext<MenuInteraction<Type>>;
    }) => void | Promise<void>,
  ): CommandDefinition {
    return {
      kind: "command",
      data: structuredClone(this.config),
      execute: async (ctx) => {
        if (ctx.interaction.data.type !== this.config.type)
          throw new TypeError("Unexpected context menu command type");
        await run({
          ctx: ctx as CommandInteractionContext<MenuInteraction<Type>>,
        });
      },
    };
  }
}

export function createCommand(config: CommandConfig): Command;
export function createCommand<const Type extends MenuType>(
  config: ContextMenuCommandConfig<Type>,
): ContextMenuCommand<Type>;
export function createCommand(
  config: CommandConfig | ContextMenuCommandConfig,
): Command | ContextMenuCommand<MenuType> {
  if (
    config.type === ApplicationCommandType.User ||
    config.type === ApplicationCommandType.Message
  )
    return new ContextMenuCommand(structuredClone(config));
  if (typeof config.description !== "string")
    throw new TypeError("Chat input commands require a description");
  return Command.create({
    ...config,
    type: ApplicationCommandType.ChatInput,
    description: config.description,
  });
}
