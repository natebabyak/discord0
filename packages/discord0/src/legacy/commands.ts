import {
  ApplicationCommandOptionType,
  ApplicationCommandType,
  type AnyInteractionDataOption,
  type ApplicationCommandDefinition,
  type ApplicationCommandOptionChoice,
  type ChannelType,
  type LeafOption,
  type SubCommandGroupOption,
  type SubCommandOption,
} from "./types";
import type {
  CommandInteractionContext,
  ComponentInteractionContext,
} from "./interactions";

type Maybe<T, Required extends boolean> = Required extends true
  ? T
  : T | undefined;
type Localizations = Record<string, string>;

type OptionKind =
  | "string"
  | "integer"
  | "number"
  | "boolean"
  | "user"
  | "channel"
  | "role"
  | "mentionable"
  | "attachment";

type OptionKindToValue = {
  string: string;
  integer: number;
  number: number;
  boolean: boolean;
  user: string;
  channel: string;
  role: string;
  mentionable: string;
  attachment: string;
};

export interface CommandOptionDescriptor<
  Kind extends OptionKind = OptionKind,
  Required extends boolean = boolean,
> {
  readonly kind: Kind;
  readonly required: Required;
}

/**
 * Typed map of option names to their descriptor metadata.
 */
export type CommandOptionsShape = Record<string, CommandOptionDescriptor>;

/**
 * Resolves a command option descriptor into its runtime option value type.
 */
export type InferOptionValue<TOption extends CommandOptionDescriptor> = Maybe<
  OptionKindToValue[TOption["kind"]],
  TOption["required"]
>;

/**
 * Infers a full runtime options object from a command's option descriptor map.
 */
export type InferOptions<TOptions extends CommandOptionsShape> = {
  [K in keyof TOptions]: InferOptionValue<TOptions[K]>;
};

/**
 * Handler function signature for slash command callbacks.
 */
export type CommandRun<TOptions extends CommandOptionsShape> = (
  ctx: CommandInteractionContext<TOptions>,
) => Promise<void> | void;

/**
 * Handler function signature for message component callbacks.
 */
export type ComponentRun = (
  ctx: ComponentInteractionContext,
) => Promise<void> | void;

/**
 * Base builder for slash command leaf options.
 */
abstract class OptionBuilderBase<
  TType extends ApplicationCommandOptionType,
  Kind extends OptionKind,
  Required extends boolean,
> {
  protected description = "";
  protected requiredValue = false as Required;
  protected nameLocalizations?: Localizations;
  protected descriptionLocalizations?: Localizations;

  abstract readonly type: TType;
  abstract readonly kind: Kind;

  setDescription(description: string): this {
    this.description = description;
    return this;
  }

  setDescriptionLocalizations(localizations: Localizations): this {
    this.descriptionLocalizations = localizations;
    return this;
  }

  setNameLocalizations(localizations: Localizations): this {
    this.nameLocalizations = localizations;
    return this;
  }

  setRequired<NextRequired extends boolean>(
    required: NextRequired,
  ): OptionBuilderBase<TType, Kind, NextRequired> {
    this.requiredValue = required as unknown as Required;
    return this as unknown as OptionBuilderBase<TType, Kind, NextRequired>;
  }

  descriptor(): CommandOptionDescriptor<Kind, Required> {
    return { kind: this.kind, required: this.requiredValue };
  }

  protected baseJson() {
    return {
      description: this.description,
      required: this.requiredValue,
      ...(this.nameLocalizations
        ? { name_localizations: this.nameLocalizations }
        : {}),
      ...(this.descriptionLocalizations
        ? { description_localizations: this.descriptionLocalizations }
        : {}),
    };
  }

  abstract toJSON(name: string): LeafOption;
}

export class StringOptionBuilder<
  Required extends boolean = false,
> extends OptionBuilderBase<
  ApplicationCommandOptionType.String,
  "string",
  Required
> {
  readonly type = ApplicationCommandOptionType.String;
  readonly kind = "string";
  #choices: ApplicationCommandOptionChoice<string>[] = [];
  #autocomplete?: boolean;
  #minLength?: number;
  #maxLength?: number;

  /** Adds a fixed choice users can select for this option. */
  addChoice(
    name: string,
    value: string,
    nameLocalizations?: Localizations,
  ): this {
    this.#choices.push({
      name,
      value,
      ...(nameLocalizations ? { name_localizations: nameLocalizations } : {}),
    });
    return this;
  }

  /** Enables or disables Discord autocomplete for this option. */
  setAutocomplete(autocomplete: boolean): this {
    this.#autocomplete = autocomplete;
    return this;
  }

  /** Sets the minimum string length accepted by Discord. */
  setMinLength(minLength: number): this {
    this.#minLength = minLength;
    return this;
  }

  /** Sets the maximum string length accepted by Discord. */
  setMaxLength(maxLength: number): this {
    this.#maxLength = maxLength;
    return this;
  }

  override setRequired<NextRequired extends boolean>(
    required: NextRequired,
  ): StringOptionBuilder<NextRequired> {
    super.setRequired(required);
    return this as unknown as StringOptionBuilder<NextRequired>;
  }

  toJSON(name: string): LeafOption {
    return {
      type: this.type,
      name,
      ...this.baseJson(),
      ...(this.#choices.length > 0 ? { choices: this.#choices } : {}),
      ...(this.#autocomplete !== undefined
        ? { autocomplete: this.#autocomplete }
        : {}),
      ...(this.#minLength !== undefined ? { min_length: this.#minLength } : {}),
      ...(this.#maxLength !== undefined ? { max_length: this.#maxLength } : {}),
    };
  }
}

/**
 * Base builder for numeric slash command options.
 */
abstract class NumericOptionBuilderBase<
  TType extends
    ApplicationCommandOptionType.Integer | ApplicationCommandOptionType.Number,
  Kind extends "integer" | "number",
  Required extends boolean,
> extends OptionBuilderBase<TType, Kind, Required> {
  #choices: ApplicationCommandOptionChoice<number>[] = [];
  #autocomplete?: boolean;
  #minValue?: number;
  #maxValue?: number;

  addChoice(
    name: string,
    value: number,
    nameLocalizations?: Localizations,
  ): this {
    this.#choices.push({
      name,
      value,
      ...(nameLocalizations ? { name_localizations: nameLocalizations } : {}),
    });
    return this;
  }

  setAutocomplete(autocomplete: boolean): this {
    this.#autocomplete = autocomplete;
    return this;
  }

  setMinValue(minValue: number): this {
    this.#minValue = minValue;
    return this;
  }

  setMaxValue(maxValue: number): this {
    this.#maxValue = maxValue;
    return this;
  }

  protected numericJson() {
    return {
      ...(this.#choices.length > 0 ? { choices: this.#choices } : {}),
      ...(this.#autocomplete !== undefined
        ? { autocomplete: this.#autocomplete }
        : {}),
      ...(this.#minValue !== undefined ? { min_value: this.#minValue } : {}),
      ...(this.#maxValue !== undefined ? { max_value: this.#maxValue } : {}),
    };
  }
}

export class IntegerOptionBuilder<
  Required extends boolean = false,
> extends NumericOptionBuilderBase<
  ApplicationCommandOptionType.Integer,
  "integer",
  Required
> {
  readonly type = ApplicationCommandOptionType.Integer;
  readonly kind = "integer";

  override setRequired<NextRequired extends boolean>(
    required: NextRequired,
  ): IntegerOptionBuilder<NextRequired> {
    super.setRequired(required);
    return this as unknown as IntegerOptionBuilder<NextRequired>;
  }

  toJSON(name: string): LeafOption {
    return {
      type: this.type,
      name,
      ...this.baseJson(),
      ...this.numericJson(),
    };
  }
}

/**
 * Builder for Discord NUMBER slash command options.
 */
export class NumberOptionBuilder<
  Required extends boolean = false,
> extends NumericOptionBuilderBase<
  ApplicationCommandOptionType.Number,
  "number",
  Required
> {
  readonly type = ApplicationCommandOptionType.Number;
  readonly kind = "number";

  override setRequired<NextRequired extends boolean>(
    required: NextRequired,
  ): NumberOptionBuilder<NextRequired> {
    super.setRequired(required);
    return this as unknown as NumberOptionBuilder<NextRequired>;
  }

  toJSON(name: string): LeafOption {
    return {
      type: this.type,
      name,
      ...this.baseJson(),
      ...this.numericJson(),
    };
  }
}

/**
 * Generic builder for simple option types without extra config.
 */
class SimpleOptionBuilder<
  TType extends
    | ApplicationCommandOptionType.Boolean
    | ApplicationCommandOptionType.User
    | ApplicationCommandOptionType.Channel
    | ApplicationCommandOptionType.Role
    | ApplicationCommandOptionType.Mentionable
    | ApplicationCommandOptionType.Attachment,
  Kind extends Exclude<OptionKind, "string" | "integer" | "number">,
  Required extends boolean,
> extends OptionBuilderBase<TType, Kind, Required> {
  readonly type: TType;
  readonly kind: Kind;
  constructor(type: TType, kind: Kind) {
    super();
    this.type = type;
    this.kind = kind;
  }

  override setRequired<NextRequired extends boolean>(
    required: NextRequired,
  ): SimpleOptionBuilder<TType, Kind, NextRequired> {
    super.setRequired(required);
    return this as unknown as SimpleOptionBuilder<TType, Kind, NextRequired>;
  }

  toJSON(name: string): LeafOption {
    return {
      type: this.type,
      name,
      ...this.baseJson(),
    } as LeafOption;
  }
}

/**
 * Builder for Discord CHANNEL slash command options.
 */
export class ChannelOptionBuilder<
  Required extends boolean = false,
> extends SimpleOptionBuilder<
  ApplicationCommandOptionType.Channel,
  "channel",
  Required
> {
  #channelTypes?: ChannelType[];
  constructor() {
    super(ApplicationCommandOptionType.Channel, "channel");
  }

  /** Restricts allowed channel types for this option. */
  setChannelTypes(channelTypes: ChannelType[]): this {
    this.#channelTypes = channelTypes;
    return this;
  }

  override setRequired<NextRequired extends boolean>(
    required: NextRequired,
  ): ChannelOptionBuilder<NextRequired> {
    super.setRequired(required);
    return this as unknown as ChannelOptionBuilder<NextRequired>;
  }

  override toJSON(name: string): LeafOption {
    return {
      ...super.toJSON(name),
      ...(this.#channelTypes ? { channel_types: this.#channelTypes } : {}),
    };
  }
}

/**
 * Builder for a slash command subcommand definition.
 */
export class SubCommandBuilder {
  readonly #options: Array<{
    name: string;
    builder: OptionBuilderBase<any, any, any>;
  }> = [];
  #description = "";
  #nameLocalizations?: Localizations;
  #descriptionLocalizations?: Localizations;

  /** Sets the subcommand description. */
  setDescription(description: string): this {
    this.#description = description;
    return this;
  }

  setNameLocalizations(localizations: Localizations): this {
    this.#nameLocalizations = localizations;
    return this;
  }

  setDescriptionLocalizations(localizations: Localizations): this {
    this.#descriptionLocalizations = localizations;
    return this;
  }

  addStringOption(
    name: string,
    configure: (
      option: StringOptionBuilder,
    ) => OptionBuilderBase<ApplicationCommandOptionType.String, "string", any>,
  ): this {
    this.#options.push({ name, builder: configure(new StringOptionBuilder()) });
    return this;
  }

  addIntegerOption(
    name: string,
    configure: (
      option: IntegerOptionBuilder,
    ) => OptionBuilderBase<
      ApplicationCommandOptionType.Integer,
      "integer",
      any
    >,
  ): this {
    this.#options.push({
      name,
      builder: configure(new IntegerOptionBuilder()),
    });
    return this;
  }

  addNumberOption(
    name: string,
    configure: (
      option: NumberOptionBuilder,
    ) => OptionBuilderBase<ApplicationCommandOptionType.Number, "number", any>,
  ): this {
    this.#options.push({ name, builder: configure(new NumberOptionBuilder()) });
    return this;
  }

  addBooleanOption(
    name: string,
    configure: (
      option: SimpleOptionBuilder<
        ApplicationCommandOptionType.Boolean,
        "boolean",
        false
      >,
    ) => SimpleOptionBuilder<
      ApplicationCommandOptionType.Boolean,
      "boolean",
      any
    >,
  ): this {
    this.#options.push({
      name,
      builder: configure(
        new SimpleOptionBuilder(
          ApplicationCommandOptionType.Boolean,
          "boolean",
        ),
      ),
    });
    return this;
  }

  addUserOption(
    name: string,
    configure: (
      option: SimpleOptionBuilder<
        ApplicationCommandOptionType.User,
        "user",
        false
      >,
    ) => SimpleOptionBuilder<ApplicationCommandOptionType.User, "user", any>,
  ): this {
    this.#options.push({
      name,
      builder: configure(
        new SimpleOptionBuilder(ApplicationCommandOptionType.User, "user"),
      ),
    });
    return this;
  }

  addChannelOption(
    name: string,
    configure: (
      option: ChannelOptionBuilder,
    ) => OptionBuilderBase<
      ApplicationCommandOptionType.Channel,
      "channel",
      any
    >,
  ): this {
    this.#options.push({
      name,
      builder: configure(new ChannelOptionBuilder()),
    });
    return this;
  }

  addRoleOption(
    name: string,
    configure: (
      option: SimpleOptionBuilder<
        ApplicationCommandOptionType.Role,
        "role",
        false
      >,
    ) => SimpleOptionBuilder<ApplicationCommandOptionType.Role, "role", any>,
  ): this {
    this.#options.push({
      name,
      builder: configure(
        new SimpleOptionBuilder(ApplicationCommandOptionType.Role, "role"),
      ),
    });
    return this;
  }

  addMentionableOption(
    name: string,
    configure: (
      option: SimpleOptionBuilder<
        ApplicationCommandOptionType.Mentionable,
        "mentionable",
        false
      >,
    ) => SimpleOptionBuilder<
      ApplicationCommandOptionType.Mentionable,
      "mentionable",
      any
    >,
  ): this {
    this.#options.push({
      name,
      builder: configure(
        new SimpleOptionBuilder(
          ApplicationCommandOptionType.Mentionable,
          "mentionable",
        ),
      ),
    });
    return this;
  }

  addAttachmentOption(
    name: string,
    configure: (
      option: SimpleOptionBuilder<
        ApplicationCommandOptionType.Attachment,
        "attachment",
        false
      >,
    ) => SimpleOptionBuilder<
      ApplicationCommandOptionType.Attachment,
      "attachment",
      any
    >,
  ): this {
    this.#options.push({
      name,
      builder: configure(
        new SimpleOptionBuilder(
          ApplicationCommandOptionType.Attachment,
          "attachment",
        ),
      ),
    });
    return this;
  }

  toJSON(name: string): SubCommandOption {
    return {
      type: ApplicationCommandOptionType.SubCommand,
      name,
      description: this.#description,
      ...(this.#nameLocalizations
        ? { name_localizations: this.#nameLocalizations }
        : {}),
      ...(this.#descriptionLocalizations
        ? { description_localizations: this.#descriptionLocalizations }
        : {}),
      ...(this.#options.length > 0
        ? {
            options: this.#options.map((option) =>
              option.builder.toJSON(option.name),
            ),
          }
        : {}),
    };
  }
}

/**
 * Builder for a slash command subcommand group definition.
 */
export class SubCommandGroupBuilder {
  readonly #subcommands: Array<{ name: string; builder: SubCommandBuilder }> =
    [];
  #description = "";
  #nameLocalizations?: Localizations;
  #descriptionLocalizations?: Localizations;

  /** Sets the subcommand group description. */
  setDescription(description: string): this {
    this.#description = description;
    return this;
  }

  setNameLocalizations(localizations: Localizations): this {
    this.#nameLocalizations = localizations;
    return this;
  }

  setDescriptionLocalizations(localizations: Localizations): this {
    this.#descriptionLocalizations = localizations;
    return this;
  }

  addSubcommand(
    name: string,
    configure: (subcommand: SubCommandBuilder) => SubCommandBuilder,
  ): this {
    this.#subcommands.push({
      name,
      builder: configure(new SubCommandBuilder()),
    });
    return this;
  }

  toJSON(name: string): SubCommandGroupOption {
    return {
      type: ApplicationCommandOptionType.SubCommandGroup,
      name,
      description: this.#description,
      ...(this.#nameLocalizations
        ? { name_localizations: this.#nameLocalizations }
        : {}),
      ...(this.#descriptionLocalizations
        ? { description_localizations: this.#descriptionLocalizations }
        : {}),
      ...(this.#subcommands.length > 0
        ? {
            options: this.#subcommands.map((subcommand) =>
              subcommand.builder.toJSON(subcommand.name),
            ),
          }
        : {}),
    };
  }
}

/**
 * Strongly-typed slash command builder with handler and component support.
 */
export class SlashCommand<
  Name extends string = string,
  TOptions extends CommandOptionsShape = {},
> {
  readonly name: Name;
  readonly #optionMap = new Map<string, OptionBuilderBase<any, any, any>>();
  readonly #subcommands = new Map<string, SubCommandBuilder>();
  readonly #groups = new Map<string, SubCommandGroupBuilder>();
  readonly #typedDescriptors: CommandOptionsShape = {};
  #description = "";
  #nameLocalizations?: Localizations;
  #descriptionLocalizations?: Localizations;
  #defaultMemberPermissions?: string | null;
  #dmPermission?: boolean;
  #nsfw?: boolean;
  #handler?: (ctx: unknown) => Promise<void> | void;
  readonly #componentHandlers: Array<{
    prefix: string;
    handler: ComponentRun;
  }> = [];

  /**
   * Creates a typed slash command builder.
   */
  constructor(name: Name, description: string) {
    this.name = name;
    this.#description = description;
  }

  /** Updates the command description. */
  setDescription(description: string): this {
    this.#description = description;
    return this;
  }

  /** Assigns localized names keyed by Discord locale code. */
  setNameLocalizations(localizations: Localizations): this {
    this.#nameLocalizations = localizations;
    return this;
  }

  /** Assigns localized descriptions keyed by Discord locale code. */
  setDescriptionLocalizations(localizations: Localizations): this {
    this.#descriptionLocalizations = localizations;
    return this;
  }

  /** Sets default member permissions required to use this command. */
  setDefaultMemberPermissions(permissions: string | null): this {
    this.#defaultMemberPermissions = permissions;
    return this;
  }

  /** Controls whether this command is usable in direct messages. */
  setDMPermission(dmPermission: boolean): this {
    this.#dmPermission = dmPermission;
    return this;
  }

  /** Marks this command as age-restricted in supported guild channels. */
  setNSFW(nsfw: boolean): this {
    this.#nsfw = nsfw;
    return this;
  }

  private addLeafOption<
    Key extends string,
    Builder extends OptionBuilderBase<any, any, any>,
  >(
    name: Key,
    builder: Builder,
  ): SlashCommand<
    Name,
    TOptions &
      Record<
        Key,
        Builder extends OptionBuilderBase<any, infer Kind, infer Required>
          ? CommandOptionDescriptor<Kind, Required>
          : never
      >
  > {
    this.#optionMap.set(name, builder);
    (this.#typedDescriptors as Record<string, CommandOptionDescriptor>)[name] =
      builder.descriptor();
    return this as unknown as SlashCommand<
      Name,
      TOptions &
        Record<
          Key,
          Builder extends OptionBuilderBase<any, infer Kind, infer Required>
            ? CommandOptionDescriptor<Kind, Required>
            : never
        >
    >;
  }

  addStringOption<
    Key extends string,
    Builder extends OptionBuilderBase<
      ApplicationCommandOptionType.String,
      "string",
      any
    >,
  >(
    name: Key,
    configure: (option: StringOptionBuilder) => Builder,
  ): SlashCommand<
    Name,
    TOptions &
      Record<
        Key,
        CommandOptionDescriptor<
          "string",
          Builder extends OptionBuilderBase<any, any, infer R> ? R : boolean
        >
      >
  > {
    return this.addLeafOption(name, configure(new StringOptionBuilder()));
  }

  addIntegerOption<
    Key extends string,
    Builder extends OptionBuilderBase<
      ApplicationCommandOptionType.Integer,
      "integer",
      any
    >,
  >(
    name: Key,
    configure: (option: IntegerOptionBuilder) => Builder,
  ): SlashCommand<
    Name,
    TOptions &
      Record<
        Key,
        CommandOptionDescriptor<
          "integer",
          Builder extends OptionBuilderBase<any, any, infer R> ? R : boolean
        >
      >
  > {
    return this.addLeafOption(name, configure(new IntegerOptionBuilder()));
  }

  addNumberOption<
    Key extends string,
    Builder extends OptionBuilderBase<
      ApplicationCommandOptionType.Number,
      "number",
      any
    >,
  >(
    name: Key,
    configure: (option: NumberOptionBuilder) => Builder,
  ): SlashCommand<
    Name,
    TOptions &
      Record<
        Key,
        CommandOptionDescriptor<
          "number",
          Builder extends OptionBuilderBase<any, any, infer R> ? R : boolean
        >
      >
  > {
    return this.addLeafOption(name, configure(new NumberOptionBuilder()));
  }

  addBooleanOption<
    Key extends string,
    Builder extends SimpleOptionBuilder<
      ApplicationCommandOptionType.Boolean,
      "boolean",
      any
    >,
  >(
    name: Key,
    configure: (
      option: SimpleOptionBuilder<
        ApplicationCommandOptionType.Boolean,
        "boolean",
        false
      >,
    ) => Builder,
  ): SlashCommand<
    Name,
    TOptions &
      Record<
        Key,
        CommandOptionDescriptor<
          "boolean",
          Builder extends SimpleOptionBuilder<any, any, infer R> ? R : boolean
        >
      >
  > {
    return this.addLeafOption(
      name,
      configure(
        new SimpleOptionBuilder(
          ApplicationCommandOptionType.Boolean,
          "boolean",
        ),
      ),
    );
  }

  addUserOption<
    Key extends string,
    Builder extends SimpleOptionBuilder<
      ApplicationCommandOptionType.User,
      "user",
      any
    >,
  >(
    name: Key,
    configure: (
      option: SimpleOptionBuilder<
        ApplicationCommandOptionType.User,
        "user",
        false
      >,
    ) => Builder,
  ): SlashCommand<
    Name,
    TOptions &
      Record<
        Key,
        CommandOptionDescriptor<
          "user",
          Builder extends SimpleOptionBuilder<any, any, infer R> ? R : boolean
        >
      >
  > {
    return this.addLeafOption(
      name,
      configure(
        new SimpleOptionBuilder(ApplicationCommandOptionType.User, "user"),
      ),
    );
  }

  addChannelOption<
    Key extends string,
    Builder extends OptionBuilderBase<
      ApplicationCommandOptionType.Channel,
      "channel",
      any
    >,
  >(
    name: Key,
    configure: (option: ChannelOptionBuilder) => Builder,
  ): SlashCommand<
    Name,
    TOptions &
      Record<
        Key,
        CommandOptionDescriptor<
          "channel",
          Builder extends OptionBuilderBase<any, any, infer R> ? R : boolean
        >
      >
  > {
    return this.addLeafOption(name, configure(new ChannelOptionBuilder()));
  }

  addRoleOption<
    Key extends string,
    Builder extends SimpleOptionBuilder<
      ApplicationCommandOptionType.Role,
      "role",
      any
    >,
  >(
    name: Key,
    configure: (
      option: SimpleOptionBuilder<
        ApplicationCommandOptionType.Role,
        "role",
        false
      >,
    ) => Builder,
  ): SlashCommand<
    Name,
    TOptions &
      Record<
        Key,
        CommandOptionDescriptor<
          "role",
          Builder extends SimpleOptionBuilder<any, any, infer R> ? R : boolean
        >
      >
  > {
    return this.addLeafOption(
      name,
      configure(
        new SimpleOptionBuilder(ApplicationCommandOptionType.Role, "role"),
      ),
    );
  }

  addMentionableOption<
    Key extends string,
    Builder extends SimpleOptionBuilder<
      ApplicationCommandOptionType.Mentionable,
      "mentionable",
      any
    >,
  >(
    name: Key,
    configure: (
      option: SimpleOptionBuilder<
        ApplicationCommandOptionType.Mentionable,
        "mentionable",
        false
      >,
    ) => Builder,
  ): SlashCommand<
    Name,
    TOptions &
      Record<
        Key,
        CommandOptionDescriptor<
          "mentionable",
          Builder extends SimpleOptionBuilder<any, any, infer R> ? R : boolean
        >
      >
  > {
    return this.addLeafOption(
      name,
      configure(
        new SimpleOptionBuilder(
          ApplicationCommandOptionType.Mentionable,
          "mentionable",
        ),
      ),
    );
  }

  addAttachmentOption<
    Key extends string,
    Builder extends SimpleOptionBuilder<
      ApplicationCommandOptionType.Attachment,
      "attachment",
      any
    >,
  >(
    name: Key,
    configure: (
      option: SimpleOptionBuilder<
        ApplicationCommandOptionType.Attachment,
        "attachment",
        false
      >,
    ) => Builder,
  ): SlashCommand<
    Name,
    TOptions &
      Record<
        Key,
        CommandOptionDescriptor<
          "attachment",
          Builder extends SimpleOptionBuilder<any, any, infer R> ? R : boolean
        >
      >
  > {
    return this.addLeafOption(
      name,
      configure(
        new SimpleOptionBuilder(
          ApplicationCommandOptionType.Attachment,
          "attachment",
        ),
      ),
    );
  }

  addSubcommand(
    name: string,
    configure: (subcommand: SubCommandBuilder) => SubCommandBuilder,
  ): this {
    this.#subcommands.set(name, configure(new SubCommandBuilder()));
    return this;
  }

  addSubcommandGroup(
    name: string,
    configure: (group: SubCommandGroupBuilder) => SubCommandGroupBuilder,
  ): this {
    this.#groups.set(name, configure(new SubCommandGroupBuilder()));
    return this;
  }

  /** Registers the command runtime handler. */
  handle(run: CommandRun<TOptions>): this {
    this.#handler = run as (ctx: unknown) => Promise<void> | void;
    return this;
  }

  /** Returns the currently configured runtime handler, if any. */
  getHandler(): ((ctx: unknown) => Promise<void> | void) | undefined {
    return this.#handler;
  }

  /** Registers a message component handler by `custom_id` prefix. */
  onComponent(prefix: string, run: ComponentRun): this {
    this.#componentHandlers.push({ prefix, handler: run });
    return this;
  }

  /** Returns all registered component handlers for this command. */
  getComponentHandlers(): Array<{ prefix: string; handler: ComponentRun }> {
    return [...this.#componentHandlers];
  }

  /** Returns the compile-time option descriptor map. */
  typedOptions(): TOptions {
    return this.#typedDescriptors as TOptions;
  }

  /** Produces a Discord API command definition payload. */
  toJSON(): ApplicationCommandDefinition {
    const options = [
      ...[...this.#optionMap.entries()].map(([name, option]) =>
        option.toJSON(name),
      ),
      ...[...this.#subcommands.entries()].map(([name, subcommand]) =>
        subcommand.toJSON(name),
      ),
      ...[...this.#groups.entries()].map(([name, group]) => group.toJSON(name)),
    ];

    return {
      name: this.name,
      description: this.#description,
      type: ApplicationCommandType.ChatInput,
      ...(this.#nameLocalizations
        ? { name_localizations: this.#nameLocalizations }
        : {}),
      ...(this.#descriptionLocalizations
        ? { description_localizations: this.#descriptionLocalizations }
        : {}),
      ...(this.#defaultMemberPermissions !== undefined
        ? { default_member_permissions: this.#defaultMemberPermissions }
        : {}),
      ...(this.#dmPermission !== undefined
        ? { dm_permission: this.#dmPermission }
        : {}),
      ...(this.#nsfw !== undefined ? { nsfw: this.#nsfw } : {}),
      ...(options.length > 0 ? { options } : {}),
    };
  }
}

/**
 * Convenience helper to create a typed `SlashCommand` from a config object.
 */
export function slashCommand<const Name extends string>(config: {
  name: Name;
  description: string;
}): SlashCommand<Name, {}> {
  return new SlashCommand(config.name, config.description);
}

/**
 * Extracts the runtime value from an interaction data option.
 */
function optionValue(
  option: AnyInteractionDataOption,
): string | number | boolean | undefined {
  if ("value" in option) return option.value;
  return undefined;
}

/**
 * Resolves incoming interaction option payloads into the typed options shape.
 */
export function resolveTypedOptions<TOptions extends CommandOptionsShape>(
  command: SlashCommand<string, TOptions>,
  options: AnyInteractionDataOption[] | undefined,
): InferOptions<TOptions> {
  const schema = command.typedOptions() as CommandOptionsShape;
  const values = new Map(
    options?.map((option) => [option.name, optionValue(option)]) ?? [],
  );
  const typed: Record<string, unknown> = {};

  for (const [name, descriptor] of Object.entries(schema)) {
    const value = values.get(name);
    if (value === undefined && descriptor.required) {
      throw new Error(`Missing required option: ${name}`);
    }
    typed[name] = value;
  }

  return typed as InferOptions<TOptions>;
}
