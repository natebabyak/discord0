import {
  type APIApplicationCommandInteraction,
  type APIChatInputApplicationCommandInteraction,
  InteractionResponseType,
} from "discord-api-types/v10";

import type { ModalData } from "../../components/create-modal";
import type { DiscordREST } from "../../rest/types";
import type { Respond } from "../types";
import { InteractionContext } from "./interaction";

/**
 * Context passed to `app.command()`, `app.user()`, and `app.message()`
 * handlers. Provides typed `c.options`, `c.showModal()`, and everything on
 * {@link InteractionContext}, such as `c.reply()` and `c.defer()`.
 *
 * @example
 * ```ts
 * app.command("ping", "Replies with Pong!", (c) => c.reply("Pong!"));
 * ```
 *
 * @see [Quick start](https://discord0.babyak.dev/start/quick-start/)
 * @see [Deferred work](https://discord0.babyak.dev/guides/deferred-work/)
 */
export class CommandContext<
  Options = Record<string, unknown>,
  I extends APIApplicationCommandInteraction =
    APIChatInputApplicationCommandInteraction,
> extends InteractionContext<I> {
  #options: Options | (() => Options);

  constructor(
    interaction: I,
    rest: DiscordREST,
    respond: Respond,
    options: Options | (() => Options) = {} as Options,
  ) {
    super(interaction, rest, respond);
    this.#options = options;
  }

  /**
   * Option values, typed from the command's option definitions. discord0
   * checks them before the handler runs, and a mismatch fails the run with a
   * `ValidationError`.
   */
  get options(): Options {
    if (typeof this.#options === "function")
      this.#options = (this.#options as () => Options)();
    return this.#options;
  }

  /** Opens a modal as the initial response. */
  showModal(data: ModalData): Promise<void> {
    return this.acknowledge(
      { type: InteractionResponseType.Modal, data },
      "modal",
    );
  }
}
