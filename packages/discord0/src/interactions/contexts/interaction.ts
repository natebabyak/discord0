import {
  ButtonStyle,
  InteractionResponseType,
  MessageFlags,
} from "discord-api-types/v10";

import {
  createActionRow,
  createButton,
} from "../../components/message-components";
import { Discord0Error } from "../../errors";
import type { DiscordREST, RESTSource } from "../../rest/types";
import { InteractionAlreadyRepliedError } from "../interaction-already-replied-error";
import type {
  EditMessageData,
  InteractionResponse,
  MessageData,
  MessageInteraction,
  Respond,
  ResponseState,
} from "../types";

function message(data: string | MessageData): MessageData {
  return typeof data === "string" ? { content: data } : data;
}

/**
 * Base context shared by {@link CommandContext}, {@link ComponentContext}, and
 * {@link ModalContext}. Provides `reply()`, `replyEphemeral()`, `defer()`,
 * `editReply()`, `getReply()`, `deleteReply()`, `followUp()`, `locale`, and
 * `requireEntitlement()`.
 *
 * An interaction takes one initial response: a reply, a deferral, a message
 * update, or a modal. A second one throws {@link InteractionAlreadyRepliedError}.
 * The REST methods need the initial response first, and throw
 * `NOT_ACKNOWLEDGED` without one.
 *
 * @see [Deferred work](https://discord0.babyak.dev/guides/deferred-work/)
 */
export class InteractionContext<
  I extends MessageInteraction = MessageInteraction,
> {
  #state: ResponseState = "pending";
  #acknowledgement: Promise<void> | undefined;
  #ephemeral = false;
  readonly #rest: RESTSource;

  constructor(
    readonly interaction: I,
    rest: RESTSource,
    private readonly respond: Respond,
  ) {
    this.#rest = rest;
  }

  /** The app's typed, rate-limited Discord REST client for this invocation. */
  get rest(): DiscordREST {
    return typeof this.#rest === "function" ? this.#rest() : this.#rest;
  }

  /** Whether the interaction has its initial response, or is sending it. */
  get acknowledged(): boolean {
    return this.#state !== "pending";
  }
  /** Whether the initial response is `defer()`, and `reply()` hasn't answered it yet. */
  get deferred(): boolean {
    return this.#state === "deferred";
  }
  /** The invoking user, in a server or a DM. */
  get user() {
    return this.interaction.member?.user ?? this.interaction.user;
  }
  /** The ID of the app the interaction is for. */
  get applicationId(): string {
    return this.interaction.application_id;
  }
  /** The user's Discord client locale for this interaction. */
  get locale() {
    return this.interaction.locale;
  }
  /** The guild's preferred locale, when the interaction is in a guild. */
  get guildLocale() {
    return this.interaction.guild_locale;
  }
  /** Entitlements for the invoking user on monetized apps. */
  get entitlements() {
    return this.interaction.entitlements;
  }

  /** Whether the invoking user has an entitlement for `skuId` that isn't deleted. */
  hasEntitlement(skuId: string): boolean {
    return this.entitlements.some(
      (entitlement) => entitlement.sku_id === skuId && !entitlement.deleted,
    );
  }

  /**
   * Returns `true` when the user has `skuId`. Otherwise replies with
   * `options.content` (default: `"Premium required."`) and a premium button,
   * ephemeral unless `options.ephemeral` is `false`, and returns `false`.
   */
  async requireEntitlement(
    skuId: string,
    options: { content?: string; ephemeral?: boolean } = {},
  ): Promise<boolean> {
    if (this.hasEntitlement(skuId)) return true;
    const body = {
      content: options.content ?? "Premium required.",
      components: [
        createActionRow([
          createButton({ style: ButtonStyle.Premium, sku_id: skuId }),
        ]),
      ],
    };
    if (options.ephemeral === false) await this.reply(body);
    else await this.replyEphemeral(body);
    return false;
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

  /**
   * Sends the initial reply. After a deferral, edits the deferred reply
   * instead. The ephemeral flag can't change after a public deferral, and
   * setting it throws `EPHEMERAL_MISMATCH`.
   */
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
        throw new Discord0Error(
          "EPHEMERAL_MISMATCH",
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

  /** Replies as `reply()` does, visible only to the invoking user. */
  replyEphemeral(data: string | MessageData): Promise<void> {
    const body = message(data);
    return this.reply({
      ...body,
      flags: (body.flags ?? 0) | MessageFlags.Ephemeral,
    });
  }

  /**
   * Acknowledges the interaction now and replies later, with `reply()` or
   * `editReply()`. Discord shows a loading state until then. Pass `true` to
   * make the later reply ephemeral (default: `false`).
   */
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

  /** Edits the original response message through Discord's REST API, and returns it. */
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

  /** Fetches the original response message from Discord's REST API. */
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

  /** Deletes the original response message. */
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

  /** Sends another message after the initial response, and returns it. */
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

  /**
   * Internal: shows `content` as an error without a second initial response.
   * Replies ephemerally when nothing was sent, or edits a deferred reply.
   */
  async replyError(content: string): Promise<void> {
    if (this.#state === "sending") await this.#acknowledgement;
    if (this.#state === "pending") await this.replyEphemeral(content);
    else if (this.#state === "deferred") await this.editReply(content);
  }

  async #requireResponse(): Promise<void> {
    if (this.#state === "sending") await this.#acknowledgement;
    if (this.#state === "pending" || this.#state === "modal")
      throw new Discord0Error(
        "NOT_ACKNOWLEDGED",
        this.#state === "modal"
          ? "This interaction opened a modal, so it has no message to edit or follow up on"
          : "Acknowledge this interaction with a message first",
      );
  }
}
