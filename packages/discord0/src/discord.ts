import {
  type APIApplicationCommandInteraction,
  type APIChatInputApplicationCommandInteraction,
  type APIInteraction,
  type APIMessageApplicationCommandInteraction,
  type APIMessageComponentInteraction,
  type APIModalSubmitInteraction,
  type APIUserApplicationCommandInteraction,
  ApplicationCommandType,
  InteractionResponseType,
  InteractionType,
} from "discord-api-types/v10";

import type { InferOptions } from "./commands/infer-options";
import { parseOptions } from "./commands/parse-options";
import type {
  CommandConfig,
  CommandData,
  CommandOption,
  ContextMenuConfig,
} from "./commands/types";
import {
  CustomId,
  type CustomIdParams,
  type InferCustomIdParams,
} from "./components/custom-id";
import { createInteractionHandler } from "./http/create-interaction-handler";
import type { AppExecutionContext } from "./http/types";
import { AutocompleteContext } from "./interactions/contexts/autocomplete";
import { CommandContext } from "./interactions/contexts/command";
import { ComponentContext } from "./interactions/contexts/component";
import { ModalContext } from "./interactions/contexts/modal";
import { CustomIdRouter } from "./interactions/custom-id-router";
import { handleAutocomplete } from "./interactions/handle-autocomplete";
import { handleMessage } from "./interactions/handle-message";
import type {
  InteractionDispatch,
  InteractionHandlingOptions,
} from "./interactions/router-types";
import type {
  AutocompleteChoices,
  InteractionResponse,
  MessageData,
  Respond,
} from "./interactions/types";
import { createREST } from "./rest/create-rest";
import type { DiscordREST, RESTOptions } from "./rest/types";

type Awaitable<T> = T | Promise<T>;
/** Return a message to reply with it, or respond through the context. */
export type Handler<Context> = (
  c: Context,
) => Awaitable<string | MessageData | void>;
/** Return choices to send them, or call `c.choices()`. */
export type AutocompleteHandler = (
  c: AutocompleteContext,
) => Awaitable<AutocompleteChoices | void>;
export type ErrorHandler = (
  error: unknown,
  interaction: APIInteraction,
) => void;

export interface DiscordOptions {
  /** Bot token (default: `DISCORD_BOT_TOKEN`). Ignored when `rest` is a client. */
  token?: string;
  /** Application public key in hex (default: `DISCORD_PUBLIC_KEY`). */
  publicKey?: string;
  /** A REST client to share, or options for the one this app creates. */
  rest?: DiscordREST | RESTOptions;
  /** Interactions endpoint path (default: `/interactions`). */
  path?: string;
  /** Request body limit in bytes (default: 1,048,576). */
  maxBodyBytes?: number;
  /** Signature freshness window in seconds (default: 300). */
  maxTimestampAge?: number;
  /** Defer slow handlers after this many milliseconds, below 3000 (default: 2000). */
  autoDeferAfterMs?: number;
  /** Privacy of automatic deferrals (default: true). */
  autoDeferEphemeral?: boolean;
}

type CommandRoute = (
  interaction: APIApplicationCommandInteraction,
  respond: Respond,
) => Promise<void>;
type CustomIdRoute<I> = (
  interaction: I,
  params: CustomIdParams,
  respond: Respond,
) => Promise<void>;

function env(...names: string[]): string | undefined {
  for (const name of names) {
    const value = globalThis.process?.env[name];
    if (value) return value;
  }
  return undefined;
}

/** `"approve:{id}"` becomes a template; IDs without `{param}` stay exact. */
function customIdPattern(customId: string | CustomId): string | CustomId {
  return typeof customId === "string" && /\{[^}]*\}/.test(customId)
    ? new CustomId(customId)
    : customId;
}

/**
 * A Discord interactions router. Register handlers, then serve `app.fetch`
 * from any Fetch-compatible host or a deployment adapter.
 *
 * ```ts
 * import { Discord } from "discord0";
 *
 * const app = new Discord();
 * app.command("ping", "Replies with Pong!", () => "Pong!");
 * export default app;
 * ```
 */
export class Discord {
  readonly #options: DiscordOptions;
  readonly #delay: number;
  readonly #commands = new Map<
    string,
    { data: CommandData; run: CommandRoute }
  >();
  readonly #autocomplete = new Map<string, AutocompleteHandler>();
  readonly #components = new CustomIdRouter<
    CustomIdRoute<APIMessageComponentInteraction>
  >("component");
  readonly #modals = new CustomIdRouter<
    CustomIdRoute<APIModalSubmitInteraction>
  >("modal");
  /** Public registrations in order, replayed by `route()` into another app. */
  readonly #registrations: ((app: Discord) => void)[] = [];
  #rest: DiscordREST | undefined;
  #endpoint: ReturnType<typeof createInteractionHandler> | undefined;
  #onError: ErrorHandler = (error) => {
    console.error("Discord interaction failed:", error);
  };

  constructor(options: DiscordOptions = {}) {
    this.#options = options;
    this.#delay = options.autoDeferAfterMs ?? 2000;
    if (!Number.isFinite(this.#delay) || this.#delay < 0 || this.#delay >= 3000)
      throw new RangeError("autoDeferAfterMs must be between 0 and 3000");
  }

  /** Typed Discord REST with rate limiting, created on first use. */
  get rest(): DiscordREST {
    const rest = this.#options.rest;
    this.#rest ??=
      rest && "GET" in rest
        ? rest
        : createREST({
            ...rest,
            token: this.#options.token ?? env("DISCORD_BOT_TOKEN", "BOT_TOKEN"),
          });
    return this.#rest;
  }

  /** Command definitions in registration order, as sent when syncing. */
  get commands(): CommandData[] {
    return [...this.#commands.values()].map(({ data }) =>
      structuredClone(data),
    );
  }

  /**
   * Registers a slash command. Pass a config with `options` to receive typed
   * values in `c.options`. Return a message from the handler to reply.
   */
  command(
    name: string,
    description: string,
    handler: Handler<CommandContext<Record<never, never>>>,
  ): this;
  command<const Options extends readonly CommandOption[] = []>(
    config: CommandConfig<Options>,
    handler: Handler<CommandContext<InferOptions<Options>>>,
  ): this;
  command(
    config: string | CommandConfig,
    description: string | Handler<CommandContext<never>>,
    handler?: Handler<CommandContext<never>>,
  ): this {
    const input: CommandConfig =
      typeof config === "string"
        ? { name: config, description: description as string }
        : config;
    const run = (handler ?? description) as Handler<
      CommandContext<Record<string, unknown>>
    >;
    if (typeof input.description !== "string")
      throw new TypeError("Slash commands require a description");
    const data = structuredClone({
      ...input,
      type: ApplicationCommandType.ChatInput,
      options: [...(input.options ?? [])],
    });
    this.#addCommand(data, (interaction, respond) => {
      if (interaction.data.type !== ApplicationCommandType.ChatInput)
        throw new TypeError("Expected a chat input command");
      // The data discriminator above establishes the chat input interaction.
      const chat = interaction as APIChatInputApplicationCommandInteraction;
      const ctx = new CommandContext(chat, this.rest, respond, () =>
        parseOptions(data.options, chat.data.options ?? []),
      );
      return handleMessage(
        ctx,
        () => {
          // Parse before the handler so invalid input never reaches it.
          void ctx.options;
          return run(ctx);
        },
        this.#handling(interaction),
      );
    });
    this.#registrations.push((app) => app.command(input, run));
    return this;
  }

  /** Registers a user context menu command. */
  user(
    config: string | ContextMenuConfig,
    handler: Handler<
      CommandContext<Record<never, never>, APIUserApplicationCommandInteraction>
    >,
  ): this {
    this.#menu(ApplicationCommandType.User, config, handler as Handler<never>);
    this.#registrations.push((app) => app.user(config, handler));
    return this;
  }

  /** Registers a message context menu command. */
  message(
    config: string | ContextMenuConfig,
    handler: Handler<
      CommandContext<
        Record<never, never>,
        APIMessageApplicationCommandInteraction
      >
    >,
  ): this {
    this.#menu(
      ApplicationCommandType.Message,
      config,
      handler as Handler<never>,
    );
    this.#registrations.push((app) => app.message(config, handler));
    return this;
  }

  /** Answers autocomplete for a slash command. Return choices to send them. */
  autocomplete(command: string, handler: AutocompleteHandler): this {
    if (this.#autocomplete.has(command))
      throw new Error(`Duplicate autocomplete: ${command}`);
    this.#autocomplete.set(command, handler);
    this.#registrations.push((app) => app.autocomplete(command, handler));
    return this;
  }

  /**
   * Handles a component custom ID. `{name}` segments, as in `"approve:{id}"`,
   * match any value and arrive typed in `c.params`. Exact IDs win over templates.
   */
  component<const Id extends string>(
    customId: Id,
    handler: Handler<ComponentContext<InferCustomIdParams<Id>>>,
  ): this;
  component<Params extends CustomIdParams>(
    customId: CustomId<Params>,
    handler: Handler<ComponentContext<Params>>,
  ): this;
  component(
    customId: string | CustomId,
    handler: Handler<ComponentContext<never>>,
  ): this {
    const run = handler as Handler<ComponentContext<CustomIdParams>>;
    this.#components.add(
      customIdPattern(customId),
      async (interaction, params, respond) => {
        const ctx = new ComponentContext(
          interaction,
          this.rest,
          respond,
          params,
        );
        await handleMessage(ctx, () => run(ctx), this.#handling(interaction));
      },
    );
    this.#registrations.push((app) => app.component(customId as string, run));
    return this;
  }

  /** Handles a modal submission custom ID; templates work as in `component`. */
  modal<const Id extends string>(
    customId: Id,
    handler: Handler<ModalContext<InferCustomIdParams<Id>>>,
  ): this;
  modal<Params extends CustomIdParams>(
    customId: CustomId<Params>,
    handler: Handler<ModalContext<Params>>,
  ): this;
  modal(
    customId: string | CustomId,
    handler: Handler<ModalContext<never>>,
  ): this {
    const run = handler as Handler<ModalContext<CustomIdParams>>;
    this.#modals.add(
      customIdPattern(customId),
      async (interaction, params, respond) => {
        const ctx = new ModalContext(interaction, this.rest, respond, params);
        await handleMessage(ctx, () => run(ctx), this.#handling(interaction));
      },
    );
    this.#registrations.push((app) => app.modal(customId as string, run));
    return this;
  }

  /** Copies every handler registered on another app, so features can live in their own files. */
  route(app: Discord): this {
    for (const register of app.#registrations) register(this);
    return this;
  }

  /** Reports handler errors. Users still see a generic ephemeral error. */
  onError(handler: ErrorHandler): this {
    this.#onError = handler;
    return this;
  }

  /** Routes an already verified interaction, for tests and custom transports. */
  dispatch(interaction: APIInteraction): InteractionDispatch {
    const {
      promise: response,
      resolve,
      reject,
    } = Promise.withResolvers<InteractionResponse>();
    const completion = this.#route(interaction, async (body) => {
      resolve(body);
    }).catch((error: unknown) => {
      this.#report(error, interaction);
      reject(error);
    });
    return { response, completion };
  }

  /** The signed interactions endpoint. Bound, so `{ fetch: app.fetch }` works. */
  fetch = (
    request: Request,
    execution?: AppExecutionContext,
  ): Promise<Response> => {
    if (!this.#endpoint) {
      const publicKey =
        this.#options.publicKey ?? env("DISCORD_PUBLIC_KEY", "PUBLIC_KEY");
      if (!publicKey)
        throw new Error(
          "Set DISCORD_PUBLIC_KEY or pass publicKey to new Discord() before serving interactions",
        );
      this.#endpoint = createInteractionHandler(this, {
        publicKey,
        path: this.#options.path,
        maxBodyBytes: this.#options.maxBodyBytes,
        maxTimestampAge: this.#options.maxTimestampAge,
      });
    }
    return this.#endpoint(request, execution);
  };

  #menu(
    type: ApplicationCommandType.User | ApplicationCommandType.Message,
    config: string | ContextMenuConfig,
    handler: Handler<never>,
  ): void {
    const input = typeof config === "string" ? { name: config } : config;
    const run = handler as Handler<
      CommandContext<Record<never, never>, APIApplicationCommandInteraction>
    >;
    this.#addCommand(
      structuredClone({ ...input, type }),
      (interaction, respond) => {
        if (interaction.data.type !== type)
          throw new TypeError("Unexpected context menu command type");
        const ctx = new CommandContext(interaction, this.rest, respond);
        return handleMessage(ctx, () => run(ctx), this.#handling(interaction));
      },
    );
  }

  #addCommand(data: CommandData, run: CommandRoute): void {
    const key = `${data.type}:${data.name}`;
    if (this.#commands.has(key))
      throw new Error(`Duplicate command: ${data.name}`);
    this.#commands.set(key, { data, run });
  }

  async #route(interaction: APIInteraction, respond: Respond): Promise<void> {
    switch (interaction.type) {
      case InteractionType.Ping:
        return respond({ type: InteractionResponseType.Pong });
      case InteractionType.ApplicationCommand: {
        const command = this.#commands.get(
          `${interaction.data.type}:${interaction.data.name}`,
        );
        if (command) return command.run(interaction, respond);
        break;
      }
      case InteractionType.ApplicationCommandAutocomplete:
        return handleAutocomplete(
          new AutocompleteContext(interaction, this.rest, respond),
          this.#autocomplete.get(interaction.data.name),
          this.#handling(interaction),
        );
      case InteractionType.MessageComponent: {
        const match = this.#components.match(interaction.data.custom_id);
        if (match) return match.handler(interaction, match.params, respond);
        break;
      }
      case InteractionType.ModalSubmit: {
        const match = this.#modals.match(interaction.data.custom_id);
        if (match) return match.handler(interaction, match.params, respond);
        break;
      }
    }
    await respond({
      type: InteractionResponseType.ChannelMessageWithSource,
      data: { content: "This interaction is no longer available.", flags: 64 },
    });
  }

  #handling(interaction: APIInteraction): InteractionHandlingOptions {
    return {
      delay: this.#delay,
      ephemeral: this.#options.autoDeferEphemeral ?? true,
      reportError: (error) => this.#report(error, interaction),
    };
  }

  #report(error: unknown, interaction: APIInteraction): void {
    try {
      this.#onError(error, interaction);
    } catch {
      /* Logging must not prevent an acknowledgement. */
    }
  }
}
