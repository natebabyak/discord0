import {
  InteractionType,
  InteractionResponseType,
  MessageFlags,
  type AnyInteraction,
  type ApplicationCommandInteraction,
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

// ─── Option Resolver ──────────────────────────────────────────────────────────

export class CommandInteractionContext<
  TOptions extends CommandOptionsShape = CommandOptionsShape,
> {
  readonly interaction: ApplicationCommandInteraction;
  readonly options: InferOptions<TOptions>;
  readonly rest: REST;
  readonly applicationId: string;

  #replied = false;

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
  ctx: CommandInteractionContext<any>,
) => Promise<void> | void;

// ─── Interaction Router ───────────────────────────────────────────────────────

export class InteractionRouter {
  readonly #handlers = new Map<
    string,
    { command: SlashCommand<string, any>; handler: CommandHandler }
  >();
  readonly #rest: REST;
  readonly #applicationId: string;

  constructor(rest: REST, applicationId: string) {
    this.#rest = rest;
    this.#applicationId = applicationId;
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

    return { type: InteractionResponseType.Pong };
  }
}
