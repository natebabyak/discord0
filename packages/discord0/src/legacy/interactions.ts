import {
  InteractionType,
  InteractionResponseType,
  MessageFlags,
  type AnyInteraction,
  type ApplicationCommandInteraction,
  type MessageComponentInteraction,
  type InteractionResponse,
  type MessageResponseData,
} from "./types";
import type { REST } from "./rest";
import {
  resolveTypedOptions,
  type CommandOptionsShape,
  type InferOptions,
  type SlashCommand,
} from "./commands";
import type { User } from "./types";

/**
 * User shape that stringifies to a Discord mention, e.g. `<@123>`.
 */
export type MentionUser = User & {
  toString(): string;
  [Symbol.toPrimitive](hint: string): string;
};

/**
 * Wraps a user object so string interpolation defaults to mention syntax.
 */
function mentionUser(user: User | undefined): MentionUser | undefined {
  if (!user) return undefined;
  const mention = `<@${user.id}>`;
  return {
    ...user,
    toString: () => mention,
    [Symbol.toPrimitive]: () => mention,
  };
}

// ─── Option Resolver ──────────────────────────────────────────────────────────

export class CommandInteractionContext<
  TOptions extends CommandOptionsShape = CommandOptionsShape,
> {
  readonly interaction: ApplicationCommandInteraction;
  readonly options: InferOptions<TOptions>;
  readonly rest: REST;
  readonly applicationId: string;

  #replied = false;

  /**
   * Context passed to slash command handlers.
   */
  constructor(
    interaction: ApplicationCommandInteraction,
    rest: REST,
    applicationId: string,
    options: InferOptions<TOptions>,
  ) {
    this.interaction = interaction;
    this.rest = rest;
    this.applicationId = applicationId;
    this.options = options;
  }

  get commandName() {
    return this.interaction.data.name;
  }

  /** The invoking user, wrapped so string interpolation resolves to `<@id>`. */
  get user() {
    return mentionUser(this.interaction.user ?? this.interaction.member?.user);
  }

  /** Guild id where the interaction originated, if present. */
  get guildId() {
    return this.interaction.guild_id;
  }

  /** Channel id where the interaction originated, if present. */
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
  ctx: CommandInteractionContext<any>,
) => Promise<void> | void;

/**
 * Handler signature for component interactions (buttons/selects).
 */
export type ComponentHandler = (
  ctx: ComponentInteractionContext,
) => Promise<void> | void;

/**
 * Context object passed to message component handlers.
 */
export class ComponentInteractionContext {
  readonly interaction: MessageComponentInteraction;
  readonly rest: REST;
  readonly applicationId: string;
  #replied = false;

  /**
   * Context passed to message component handlers.
   */
  constructor(
    interaction: MessageComponentInteraction,
    rest: REST,
    applicationId: string,
  ) {
    this.interaction = interaction;
    this.rest = rest;
    this.applicationId = applicationId;
  }

  get customId() {
    return this.interaction.data.custom_id;
  }

  /** The component-acting user, wrapped for mention-friendly interpolation. */
  get user() {
    return mentionUser(this.interaction.user ?? this.interaction.member?.user);
  }

  /** Updates the originating message for this component interaction. */
  async update(data: MessageResponseData): Promise<void> {
    if (this.#replied) throw new Error("Already replied to this interaction");
    this.#replied = true;
    await this.rest.createInteractionResponse(
      this.interaction.id,
      this.interaction.token,
      { type: InteractionResponseType.UpdateMessage, data },
    );
  }

  /** Acknowledges the component interaction without immediately changing content. */
  async deferUpdate(): Promise<void> {
    if (this.#replied) throw new Error("Already replied to this interaction");
    this.#replied = true;
    await this.rest.createInteractionResponse(
      this.interaction.id,
      this.interaction.token,
      { type: InteractionResponseType.DeferredUpdateMessage },
    );
  }

  /** Sends an ephemeral component response visible only to the actor. */
  async replyEphemeral(
    data: Omit<MessageResponseData, "flags">,
  ): Promise<void> {
    if (this.#replied) throw new Error("Already replied to this interaction");
    this.#replied = true;
    await this.rest.createInteractionResponse(
      this.interaction.id,
      this.interaction.token,
      {
        type: InteractionResponseType.ChannelMessageWithSource,
        data: { ...data, flags: MessageFlags.Ephemeral },
      },
    );
  }
}

// ─── Interaction Router ───────────────────────────────────────────────────────

export class InteractionRouter {
  readonly #handlers = new Map<
    string,
    { command: SlashCommand<string, any>; handler: CommandHandler }
  >();
  readonly #componentHandlers: Array<{
    prefix: string;
    handler: ComponentHandler;
  }> = [];
  readonly #rest: REST;
  readonly #applicationId: string;

  /**
   * Creates an interaction router bound to the REST client and application id.
   */
  constructor(rest: REST, applicationId: string) {
    this.#rest = rest;
    this.#applicationId = applicationId;
  }

  /**
   * Registers a component handler for matching `custom_id` prefixes.
   */
  component(prefix: string, handler: ComponentHandler): this {
    this.#componentHandlers.push({ prefix, handler });
    return this;
  }

  /** Register a typed slash command handler */
  command<const TOptions extends CommandOptionsShape>(
    command: SlashCommand<string, TOptions>,
    handler: (ctx: CommandInteractionContext<TOptions>) => Promise<void> | void,
  ): this {
    this.#handlers.set(command.name, {
      command,
      handler: handler as CommandHandler,
    });
    return this;
  }

  /** Process an already-parsed interaction object */
  async handle(interaction: AnyInteraction): Promise<InteractionResponse> {
    if (interaction.type === InteractionType.Ping) {
      return { type: InteractionResponseType.Pong };
    }

    if (interaction.type === InteractionType.ApplicationCommand) {
      const entry = this.#handlers.get(interaction.data.name);

      if (!entry) {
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
        resolveTypedOptions(entry.command, interaction.data.options),
      );

      try {
        await entry.handler(ctx);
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

    if (interaction.type === InteractionType.MessageComponent) {
      const entry = this.#componentHandlers.find((candidate) =>
        interaction.data.custom_id.startsWith(candidate.prefix),
      );

      if (!entry) return { type: InteractionResponseType.Pong };

      const ctx = new ComponentInteractionContext(
        interaction,
        this.#rest,
        this.#applicationId,
      );

      try {
        await entry.handler(ctx);
      } catch (err) {
        console.error("Error in component handler:", err);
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

      return { type: InteractionResponseType.Pong };
    }

    return { type: InteractionResponseType.Pong };
  }
}
