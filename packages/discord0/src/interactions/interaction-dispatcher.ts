import {
  type APIInteraction,
  InteractionResponseType,
  InteractionType,
} from "discord-api-types/v10";

import type { DiscordREST } from "../rest/types";
import type {
  InteractionDispatch,
  InteractionHandlingOptions,
  RouterOptions,
} from "./router-types";
import type { InteractionResponse, Respond } from "./types";

type InteractionFor<Type extends APIInteraction["type"]> = Extract<
  APIInteraction,
  { type: Type }
>;

/** Dispatches registered routes without importing any optional handler/context. */
export class InteractionDispatcher {
  readonly #routes = new Map<
    APIInteraction["type"],
    (interaction: APIInteraction, respond: Respond) => void | Promise<void>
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

  route<const Type extends APIInteraction["type"]>(
    type: Type,
    run: (
      interaction: InteractionFor<Type>,
      respond: Respond,
    ) => void | Promise<void>,
  ): void {
    if (this.#routes.has(type))
      throw new Error(`Duplicate interaction route: ${type}`);
    this.#routes.set(type, (interaction, respond) => {
      if (interaction.type !== type)
        throw new TypeError("Unexpected interaction route");
      // Registration and dispatch share this exact interaction discriminator.
      return run(interaction as InteractionFor<Type>, respond);
    });
  }

  handlingOptions(interaction: APIInteraction): InteractionHandlingOptions {
    return {
      delay: this.#delay,
      ephemeral: this.options.autoDeferEphemeral ?? true,
      reportError: (error) => this.reportError(error, interaction),
    };
  }

  dispatch(interaction: APIInteraction): InteractionDispatch {
    let resolve!: (response: InteractionResponse) => void;
    let reject!: (error: unknown) => void;
    const response = new Promise<InteractionResponse>((yes, no) => {
      resolve = yes;
      reject = no;
    });
    const completion = this.#run(interaction, async (body) => {
      resolve(body);
    }).catch((error: unknown) => {
      this.reportError(error, interaction);
      reject(error);
    });
    return { response, completion };
  }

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
    const route = this.#routes.get(interaction.type);
    if (route) {
      await route(interaction, respond);
      return;
    }
    if (interaction.type === InteractionType.ApplicationCommandAutocomplete) {
      await respond({
        type: InteractionResponseType.ApplicationCommandAutocompleteResult,
        data: { choices: [] },
      });
    } else
      await respond({
        type: InteractionResponseType.ChannelMessageWithSource,
        data: {
          content: "This interaction is no longer available.",
          flags: 64,
        },
      });
  }

  reportError(error: unknown, interaction: APIInteraction): void {
    try {
      if (this.options.onError) this.options.onError(error, interaction);
      else console.error("Discord interaction failed:", error);
    } catch {
      /* Logging must not prevent an acknowledgement. */
    }
  }
}
