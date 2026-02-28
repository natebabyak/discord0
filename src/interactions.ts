import {
  InteractionType,
  InteractionResponseType,
  MessageFlags,
  ApplicationCommandOptionType,
  type AnyInteraction,
  type ApplicationCommandInteraction,
  type InteractionResponse,
  type MessageResponseData,
  type AnyInteractionDataOption,
  type Snowflake,
  type ResolvedData,
} from "./types";
import type { REST } from "./rest";

// ─── Option Resolver ──────────────────────────────────────────────────────────

export class OptionResolver {
  readonly #options: Map<string, AnyInteractionDataOption>;
  readonly resolved: ResolvedData | undefined;

  constructor(
    options: AnyInteractionDataOption[] | undefined,
    resolved: ResolvedData | undefined,
  ) {
    this.#options = new Map(options?.map((o) => [o.name, o]) ?? []);
    this.resolved = resolved;
  }

  private get<T extends AnyInteractionDataOption>(name: string): T | undefined {
    return this.#options.get(name) as T | undefined;
  }

  getString(name: string, required: true): string;
  getString(name: string, required?: false): string | undefined;
  getString(name: string, required = false): string | undefined {
    const opt = this.get(name);
    if (!opt) {
      if (required) throw new Error(`Missing required option: ${name}`);
      return undefined;
    }
    if (opt.type !== ApplicationCommandOptionType.String)
      throw new Error(`Option ${name} is not a string`);
    return opt.value;
  }

  getInteger(name: string, required: true): number;
  getInteger(name: string, required?: false): number | undefined;
  getInteger(name: string, required = false): number | undefined {
    const opt = this.get(name);
    if (!opt) {
      if (required) throw new Error(`Missing required option: ${name}`);
      return undefined;
    }
    if (opt.type !== ApplicationCommandOptionType.Integer)
      throw new Error(`Option ${name} is not an integer`);
    return opt.value;
  }

  getNumber(name: string, required: true): number;
  getNumber(name: string, required?: false): number | undefined;
  getNumber(name: string, required = false): number | undefined {
    const opt = this.get(name);
    if (!opt) {
      if (required) throw new Error(`Missing required option: ${name}`);
      return undefined;
    }
    if (opt.type !== ApplicationCommandOptionType.Number)
      throw new Error(`Option ${name} is not a number`);
    return opt.value;
  }

  getBoolean(name: string, required: true): boolean;
  getBoolean(name: string, required?: false): boolean | undefined;
  getBoolean(name: string, required = false): boolean | undefined {
    const opt = this.get(name);
    if (!opt) {
      if (required) throw new Error(`Missing required option: ${name}`);
      return undefined;
    }
    if (opt.type !== ApplicationCommandOptionType.Boolean)
      throw new Error(`Option ${name} is not a boolean`);
    return opt.value;
  }

  getUserId(name: string, required: true): Snowflake;
  getUserId(name: string, required?: false): Snowflake | undefined;
  getUserId(name: string, required = false): Snowflake | undefined {
    const opt = this.get(name);
    if (!opt) {
      if (required) throw new Error(`Missing required option: ${name}`);
      return undefined;
    }
    if (opt.type !== ApplicationCommandOptionType.User)
      throw new Error(`Option ${name} is not a user`);
    return opt.value;
  }

  getRoleId(name: string, required: true): Snowflake;
  getRoleId(name: string, required?: false): Snowflake | undefined;
  getRoleId(name: string, required = false): Snowflake | undefined {
    const opt = this.get(name);
    if (!opt) {
      if (required) throw new Error(`Missing required option: ${name}`);
      return undefined;
    }
    if (opt.type !== ApplicationCommandOptionType.Role)
      throw new Error(`Option ${name} is not a role`);
    return opt.value;
  }

  getAttachmentId(name: string, required: true): Snowflake;
  getAttachmentId(name: string, required?: false): Snowflake | undefined;
  getAttachmentId(name: string, required = false): Snowflake | undefined {
    const opt = this.get(name);
    if (!opt) {
      if (required) throw new Error(`Missing required option: ${name}`);
      return undefined;
    }
    if (opt.type !== ApplicationCommandOptionType.Attachment)
      throw new Error(`Option ${name} is not an attachment`);
    const id = opt.value;
    return id;
  }

  /** Get a resolved attachment object directly */
  getAttachment(
    name: string,
    required: true,
  ): NonNullable<ResolvedData["attachments"]>[string];
  getAttachment(
    name: string,
    required?: false,
  ): NonNullable<ResolvedData["attachments"]>[string] | undefined;
  getAttachment(name: string, required = false) {
    const id = this.getAttachmentId(name, required as true);
    if (!id) return undefined;
    return this.resolved?.attachments?.[id];
  }

  /** Resolve sub-command / sub-command-group into a nested OptionResolver */
  getSubCommand(): { name: string; resolver: OptionResolver } | undefined {
    for (const opt of this.#options.values()) {
      if (opt.type === ApplicationCommandOptionType.SubCommand) {
        return {
          name: opt.name,
          resolver: new OptionResolver(opt.options, this.resolved),
        };
      }
      if (opt.type === ApplicationCommandOptionType.SubCommandGroup) {
        const sub = opt.options?.[0];
        if (sub) {
          return {
            name: `${opt.name}/${sub.name}`,
            resolver: new OptionResolver(sub.options, this.resolved),
          };
        }
      }
    }
    return undefined;
  }
}

// ─── Interaction Context ──────────────────────────────────────────────────────

export class CommandInteractionContext {
  readonly interaction: ApplicationCommandInteraction;
  readonly options: OptionResolver;
  readonly rest: REST;
  readonly applicationId: string;

  #replied = false;

  constructor(
    interaction: ApplicationCommandInteraction,
    rest: REST,
    applicationId: string,
  ) {
    this.interaction = interaction;
    this.rest = rest;
    this.applicationId = applicationId;
    this.options = new OptionResolver(
      interaction.data.options,
      interaction.data.resolved,
    );
  }

  get commandName() {
    return this.interaction.data.name;
  }

  get user() {
    return this.interaction.user ?? this.interaction.member?.user;
  }

  get guildId() {
    return this.interaction.guild_id;
  }

  get channelId() {
    return this.interaction.channel_id;
  }

  /** Send an immediate reply */
  async reply(data: MessageResponseData): Promise<void> {
    if (this.#replied) throw new Error("Already replied to this interaction");
    this.#replied = true;
    await this.rest.createInteractionResponse(
      this.interaction.id,
      this.interaction.token,
      { type: InteractionResponseType.ChannelMessageWithSource, data },
    );
  }

  /** Reply ephemerally (only visible to invoking user) */
  async replyEphemeral(
    data: Omit<MessageResponseData, "flags">,
  ): Promise<void> {
    return this.reply({ ...data, flags: MessageFlags.Ephemeral });
  }

  /** Defer the reply (shows "Bot is thinking...") */
  async defer(ephemeral = false): Promise<void> {
    if (this.#replied) throw new Error("Already replied to this interaction");
    this.#replied = true;
    await this.rest.createInteractionResponse(
      this.interaction.id,
      this.interaction.token,
      {
        type: InteractionResponseType.DeferredChannelMessageWithSource,
        data: ephemeral ? { flags: MessageFlags.Ephemeral } : undefined,
      },
    );
  }

  /** Edit the deferred reply (call after defer()) */
  editReply(data: MessageResponseData): Promise<void> {
    return this.rest.editOriginalInteractionResponse(
      this.applicationId,
      this.interaction.token,
      data,
    );
  }

  /** Send a followup after replying or deferring */
  followUp(data: MessageResponseData): Promise<void> {
    return this.rest.createFollowupMessage(
      this.applicationId,
      this.interaction.token,
      data,
    );
  }

  /** Delete the original reply */
  deleteReply(): Promise<void> {
    return this.rest.deleteOriginalInteractionResponse(
      this.applicationId,
      this.interaction.token,
    );
  }
}

// ─── Handler Types ────────────────────────────────────────────────────────────

export type CommandHandler = (
  ctx: CommandInteractionContext,
) => Promise<void> | void;

// ─── Interaction Router ───────────────────────────────────────────────────────

export class InteractionRouter {
  readonly #handlers = new Map<string, CommandHandler>();
  readonly #rest: REST;
  readonly #applicationId: string;

  constructor(rest: REST, applicationId: string) {
    this.#rest = rest;
    this.#applicationId = applicationId;
  }

  /** Register a handler for a named command */
  command(name: string, handler: CommandHandler): this {
    this.#handlers.set(name, handler);
    return this;
  }

  /** Process an already-parsed interaction object */
  async handle(interaction: AnyInteraction): Promise<InteractionResponse> {
    if (interaction.type === InteractionType.Ping) {
      return { type: InteractionResponseType.Pong };
    }

    if (interaction.type === InteractionType.ApplicationCommand) {
      const handler = this.#handlers.get(interaction.data.name);

      if (!handler) {
        console.warn(
          `No handler registered for command: ${interaction.data.name}`,
        );
        return {
          type: InteractionResponseType.ChannelMessageWithSource,
          data: { content: "Unknown command.", flags: MessageFlags.Ephemeral },
        };
      }

      const ctx = new CommandInteractionContext(
        interaction,
        this.#rest,
        this.#applicationId,
      );

      try {
        await handler(ctx);
      } catch (err) {
        console.error(
          `Error in command handler for "${interaction.data.name}":`,
          err,
        );
        // Attempt a fallback reply if we haven't responded yet
        try {
          await this.#rest.createInteractionResponse(
            interaction.id,
            interaction.token,
            {
              type: InteractionResponseType.ChannelMessageWithSource,
              data: {
                content: "An error occurred.",
                flags: MessageFlags.Ephemeral,
              },
            },
          );
        } catch {}
      }

      // The handler owns responding; we return a no-op sentinel here
      // (the real response was already sent via ctx.reply/defer)
      return { type: InteractionResponseType.Pong }; // won't be used
    }

    return { type: InteractionResponseType.Pong };
  }
}
