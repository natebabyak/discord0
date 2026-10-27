import {
  type APIApplicationCommandAutocompleteInteraction,
  type APIApplicationCommandInteraction,
  type APIChatInputApplicationCommandInteraction,
  type APIInteraction,
  type APIMessageComponentInteraction,
  type APIModalSubmitInteraction,
  ApplicationCommandType,
  ComponentType,
  InteractionResponseType,
  InteractionType,
  MessageFlags,
} from "discord-api-types/v10";

import type { DiscordREST } from "./client";
import type { CommandDefinition } from "./commands/create-command";
import type { ModalData } from "./components/modal";
import type { components, operations } from "./schema";

export type InteractionResponse =
  operations["create_interaction_response"]["requestBody"]["content"]["application/json"];
export type MessageData =
  components["schemas"]["IncomingWebhookInteractionRequest"];
export type EditMessageData =
  components["schemas"]["IncomingWebhookUpdateRequestPartial"];
export type AutocompleteChoices =
  { name: string; value: string }[] | { name: string; value: number }[];
type MessageInteraction =
  | APIApplicationCommandInteraction
  | APIMessageComponentInteraction
  | APIModalSubmitInteraction;
type ResponseState =
  "pending" | "sending" | "deferred" | "replied" | "modal" | "updated";
type Respond = (response: InteractionResponse) => Promise<void>;

export class InteractionAlreadyRepliedError extends Error {
  constructor() {
    super("This interaction has already been acknowledged");
    this.name = "InteractionAlreadyRepliedError";
  }
}

function message(data: string | MessageData): MessageData {
  return typeof data === "string" ? { content: data } : data;
}

export class InteractionContext<
  I extends MessageInteraction = MessageInteraction,
> {
  #state: ResponseState = "pending";
  #acknowledgement: Promise<void> | undefined;
  #ephemeral = false;

  constructor(
    readonly interaction: I,
    readonly rest: DiscordREST,
    private readonly respond: Respond,
  ) {}

  get acknowledged(): boolean {
    return this.#state !== "pending";
  }
  get deferred(): boolean {
    return this.#state === "deferred";
  }
  get user() {
    return this.interaction.member?.user ?? this.interaction.user;
  }
  get applicationId(): string {
    return this.interaction.application_id;
  }

  protected async acknowledge(
    response: InteractionResponse,
    state: ResponseState,
  ): Promise<void> {
    if (this.#state !== "pending") throw new InteractionAlreadyRepliedError();
    this.#state = "sending";
    this.#acknowledgement = Promise.resolve().then(() =>
      this.respond(response),
    );
    try {
      await this.#acknowledgement;
      this.#state = state;
    } catch (error) {
      this.#state = "pending";
      throw error;
    }
  }

  async reply(data: string | MessageData): Promise<void> {
    const body = message(data);
    // An automatic defer may still be completing via the REST callback transport.
    if (this.#state === "sending") await this.#acknowledgement;
    if (this.#state === "deferred") {
      if (
        body.flags !== undefined &&
        body.flags !== null &&
        Boolean(body.flags & MessageFlags.Ephemeral) &&
        !this.#ephemeral
      ) {
        throw new Error(
          "The ephemeral status of a deferred reply cannot be changed",
        );
      }
      this.#state = "replied";
      try {
        const { flags, ...edit } = body;
        const editableFlags = (flags ?? 0) & ~MessageFlags.Ephemeral;
        await this.editReply({
          ...edit,
          ...(editableFlags ? { flags: editableFlags } : {}),
        });
      } catch (error) {
        this.#state = "deferred";
        throw error;
      }
      return;
    }
    await this.acknowledge(
      { type: InteractionResponseType.ChannelMessageWithSource, data: body },
      "replied",
    );
  }

  replyEphemeral(data: string | MessageData): Promise<void> {
    const body = message(data);
    return this.reply({
      ...body,
      flags: (body.flags ?? 0) | MessageFlags.Ephemeral,
    });
  }

  async defer(ephemeral = false): Promise<void> {
    if (this.acknowledged) throw new InteractionAlreadyRepliedError();
    this.#ephemeral = ephemeral;
    await this.acknowledge(
      {
        type: InteractionResponseType.DeferredChannelMessageWithSource,
        data: ephemeral ? { flags: MessageFlags.Ephemeral } : {},
      },
      "deferred",
    );
  }

  async editReply(data: string | EditMessageData) {
    await this.#requireResponse();
    const result = await this.rest.PATCH(
      "/webhooks/{webhook_id}/{webhook_token}/messages/@original",
      {
        params: {
          path: {
            webhook_id: this.applicationId,
            webhook_token: this.interaction.token,
          },
        },
        body: typeof data === "string" ? { content: data } : data,
      },
    );
    return result.data;
  }

  async getReply() {
    await this.#requireResponse();
    const result = await this.rest.GET(
      "/webhooks/{webhook_id}/{webhook_token}/messages/@original",
      {
        params: {
          path: {
            webhook_id: this.applicationId,
            webhook_token: this.interaction.token,
          },
        },
      },
    );
    return result.data;
  }

  async deleteReply(): Promise<void> {
    await this.#requireResponse();
    await this.rest.DELETE(
      "/webhooks/{webhook_id}/{webhook_token}/messages/@original",
      {
        params: {
          path: {
            webhook_id: this.applicationId,
            webhook_token: this.interaction.token,
          },
        },
      },
    );
  }

  async followUp(data: string | MessageData) {
    await this.#requireResponse();
    const result = await this.rest.POST(
      "/webhooks/{webhook_id}/{webhook_token}",
      {
        params: {
          path: {
            webhook_id: this.applicationId,
            webhook_token: this.interaction.token,
          },
          query: { wait: true },
        },
        body: message(data),
      },
    );
    return result.data;
  }

  /** Finish an error response without attempting a second acknowledgement. */
  async replyError(content: string): Promise<void> {
    if (this.#state === "sending") await this.#acknowledgement;
    if (this.#state === "pending") await this.replyEphemeral(content);
    else if (this.#state === "deferred") await this.editReply(content);
  }

  async #requireResponse(): Promise<void> {
    if (this.#state === "sending") await this.#acknowledgement;
    if (this.#state === "pending" || this.#state === "modal")
      throw new Error("Acknowledge this interaction with a message first");
  }
}

export class CommandInteractionContext<
  I extends APIApplicationCommandInteraction =
    APIChatInputApplicationCommandInteraction,
> extends InteractionContext<I> {
  showModal(data: ModalData): Promise<void> {
    return this.acknowledge(
      { type: InteractionResponseType.Modal, data },
      "modal",
    );
  }
}

export class ComponentInteractionContext extends InteractionContext<APIMessageComponentInteraction> {
  get customId(): string {
    return this.interaction.data.custom_id;
  }
  get values(): readonly string[] {
    return "values" in this.interaction.data
      ? this.interaction.data.values
      : [];
  }

  update(data: string | EditMessageData): Promise<void> {
    return this.acknowledge(
      {
        type: InteractionResponseType.UpdateMessage,
        data: typeof data === "string" ? { content: data } : data,
      },
      "updated",
    );
  }
  deferUpdate(): Promise<void> {
    return this.acknowledge(
      { type: InteractionResponseType.DeferredMessageUpdate },
      "updated",
    );
  }
  showModal(data: ModalData): Promise<void> {
    return this.acknowledge(
      { type: InteractionResponseType.Modal, data },
      "modal",
    );
  }
}

export class ModalInteractionContext extends InteractionContext<APIModalSubmitInteraction> {
  get customId(): string {
    return this.interaction.data.custom_id;
  }

  /** Supports both legacy action rows and current label-based text inputs. */
  text(customId: string): string | undefined {
    for (const component of this.interaction.data.components) {
      if (component.type === ComponentType.ActionRow) {
        for (const field of component.components) {
          if (
            field.type === ComponentType.TextInput &&
            field.custom_id === customId
          )
            return field.value;
        }
      } else if (component.type === ComponentType.Label) {
        const field = component.component;
        if (
          field.type === ComponentType.TextInput &&
          field.custom_id === customId
        )
          return field.value;
      }
    }
    return undefined;
  }

  update(data: string | EditMessageData): Promise<void> {
    if (!this.interaction.message)
      throw new Error("This modal was not opened from a message");
    return this.acknowledge(
      {
        type: InteractionResponseType.UpdateMessage,
        data: typeof data === "string" ? { content: data } : data,
      },
      "updated",
    );
  }
  deferUpdate(): Promise<void> {
    if (!this.interaction.message)
      throw new Error("This modal was not opened from a message");
    return this.acknowledge(
      { type: InteractionResponseType.DeferredMessageUpdate },
      "updated",
    );
  }
}

export class AutocompleteContext {
  #acknowledged = false;
  constructor(
    readonly interaction: APIApplicationCommandAutocompleteInteraction,
    readonly rest: DiscordREST,
    private readonly respond: Respond,
  ) {}
  get acknowledged(): boolean {
    return this.#acknowledged;
  }
  async choices(choices: AutocompleteChoices): Promise<void> {
    if (this.#acknowledged) throw new InteractionAlreadyRepliedError();
    if (choices.length > 25)
      throw new RangeError("Autocomplete supports at most 25 choices");
    this.#acknowledged = true;
    try {
      if (
        choices.every(
          (choice): choice is { name: string; value: string } =>
            typeof choice.value === "string",
        )
      ) {
        await this.respond({
          type: InteractionResponseType.ApplicationCommandAutocompleteResult,
          data: { choices },
        });
      } else if (
        choices.every(
          (choice): choice is { name: string; value: number } =>
            typeof choice.value === "number" && Number.isFinite(choice.value),
        )
      ) {
        await this.respond({
          type: InteractionResponseType.ApplicationCommandAutocompleteResult,
          data: { choices },
        });
      } else
        throw new TypeError("Autocomplete choices must have one value type");
    } catch (error) {
      this.#acknowledged = false;
      throw error;
    }
  }
}

export interface RouterOptions {
  /** Must be below Discord's 3-second initial response deadline. */
  autoDeferAfterMs?: number;
  /** Privacy of automatic deferred messages (default: true). */
  autoDeferEphemeral?: boolean;
  onError?: (error: unknown, interaction: APIInteraction) => void;
}

export interface InteractionDispatch {
  response: Promise<InteractionResponse>;
  /** Pass to the host's waitUntil to keep deferred work alive on serverless runtimes. */
  completion: Promise<void>;
}

export class InteractionRouter {
  readonly #commands = new Map<string, CommandDefinition>();
  readonly #components = new Map<
    string,
    (ctx: ComponentInteractionContext) => void | Promise<void>
  >();
  readonly #modals = new Map<
    string,
    (ctx: ModalInteractionContext) => void | Promise<void>
  >();
  readonly #delay: number;

  constructor(
    readonly rest: DiscordREST,
    readonly options: RouterOptions = {},
  ) {
    this.#delay = options.autoDeferAfterMs ?? 2000;
    if (!Number.isFinite(this.#delay) || this.#delay < 0 || this.#delay >= 3000)
      throw new RangeError("autoDeferAfterMs must be between 0 and 3000");
  }

  command(command: CommandDefinition): this {
    const key = `${command.data.type ?? ApplicationCommandType.ChatInput}:${command.data.name}`;
    if (this.#commands.has(key))
      throw new Error(`Duplicate command: ${command.data.name}`);
    this.#commands.set(key, command);
    return this;
  }
  get commands(): readonly CommandDefinition[] {
    return [...this.#commands.values()];
  }

  component(
    customId: string,
    run: (ctx: ComponentInteractionContext) => void | Promise<void>,
  ): this {
    if (this.#components.has(customId))
      throw new Error(`Duplicate component: ${customId}`);
    this.#components.set(customId, run);
    return this;
  }
  modal(
    customId: string,
    run: (ctx: ModalInteractionContext) => void | Promise<void>,
  ): this {
    if (this.#modals.has(customId))
      throw new Error(`Duplicate modal: ${customId}`);
    this.#modals.set(customId, run);
    return this;
  }

  /** Inline HTTP response, with a separate promise for work after deferral. */
  dispatch(interaction: APIInteraction): InteractionDispatch {
    let resolve!: (response: InteractionResponse) => void;
    let reject!: (error: unknown) => void;
    const response = new Promise<InteractionResponse>((yes, no) => {
      resolve = yes;
      reject = no;
    });
    const completion = this.#run(interaction, async (body) => {
      resolve(body);
    }).catch((error) => {
      this.#report(error, interaction);
      reject(error);
    });
    return { response, completion };
  }

  /** Dispatch a typed Gateway interaction using the REST callback endpoint. */
  async handle(interaction: APIInteraction): Promise<void> {
    await this.#run(interaction, async (body) => {
      await this.rest.POST(
        "/interactions/{interaction_id}/{interaction_token}/callback",
        {
          params: {
            path: {
              interaction_id: interaction.id,
              interaction_token: interaction.token,
            },
          },
          body,
        },
      );
    });
  }

  async #run(interaction: APIInteraction, respond: Respond): Promise<void> {
    if (interaction.type === InteractionType.Ping) {
      await respond({ type: InteractionResponseType.Pong });
      return;
    }
    if (interaction.type === InteractionType.ApplicationCommandAutocomplete) {
      const ctx = new AutocompleteContext(interaction, this.rest, respond);
      const fallback = async () => {
        if (!ctx.acknowledged) await ctx.choices([]);
      };
      const timer = setTimeout(() => {
        void fallback().catch((error) => this.#report(error, interaction));
      }, this.#delay);
      try {
        await this.#commands
          .get(`${ApplicationCommandType.ChatInput}:${interaction.data.name}`)
          ?.autocomplete?.(ctx);
      } catch (error) {
        this.#report(error, interaction);
      } finally {
        clearTimeout(timer);
        await fallback();
      }
      return;
    }

    let ctx: InteractionContext;
    let run: (() => void | Promise<void>) | undefined;
    switch (interaction.type) {
      case InteractionType.ApplicationCommand: {
        const commandContext = new CommandInteractionContext(
          interaction,
          this.rest,
          respond,
        );
        ctx = commandContext;
        const command = this.#commands.get(
          `${interaction.data.type}:${interaction.data.name}`,
        );
        if (command) run = () => command.execute(commandContext);
        break;
      }
      case InteractionType.MessageComponent: {
        const componentContext = new ComponentInteractionContext(
          interaction,
          this.rest,
          respond,
        );
        ctx = componentContext;
        const handler = this.#components.get(componentContext.customId);
        if (handler) run = () => handler(componentContext);
        break;
      }
      case InteractionType.ModalSubmit: {
        const modalContext = new ModalInteractionContext(
          interaction,
          this.rest,
          respond,
        );
        ctx = modalContext;
        const handler = this.#modals.get(modalContext.customId);
        if (handler) run = () => handler(modalContext);
        break;
      }
    }
    let automaticAcknowledgement: Promise<void> | undefined;
    const timer = setTimeout(() => {
      if (!ctx.acknowledged)
        automaticAcknowledgement = ctx
          .defer(this.options.autoDeferEphemeral ?? true)
          .catch((error) => this.#report(error, interaction));
    }, this.#delay);
    try {
      if (!run)
        await ctx.replyEphemeral("This interaction is no longer available.");
      else await run();
      await automaticAcknowledgement;
      if (!ctx.acknowledged)
        await ctx.replyEphemeral(
          "This interaction did not produce a response.",
        );
    } catch (error) {
      this.#report(error, interaction);
      await ctx.replyError(
        "Something went wrong while handling this interaction.",
      );
    } finally {
      clearTimeout(timer);
    }
  }

  #report(error: unknown, interaction: APIInteraction): void {
    try {
      if (this.options.onError) this.options.onError(error, interaction);
      else console.error("Discord interaction failed:", error);
    } catch {
      /* Error reporting must not prevent acknowledgement. */
    }
  }
}
