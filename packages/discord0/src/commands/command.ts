import type { StandardSchemaV1 } from "@standard-schema/spec";
import { ApplicationCommandType } from "discord-api-types/v10";

import type { AutocompleteContext } from "../interactions/contexts/autocomplete-context";
import type { CommandInteractionContext } from "../interactions/contexts/command-context";
import { validate } from "../validation/validate";
import type { CommandInput } from "./infer-options";
import { parseOptions } from "./parse-options";
import type { CommandConfig, CommandDefinition, CommandOption } from "./types";

/** Immutable builder: schema transformations run before the handler. */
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
