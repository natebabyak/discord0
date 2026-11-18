import { InteractionType } from "discord-api-types/v10";

import type { CustomId, CustomIdParams } from "../components/custom-id";
import { ModalInteractionContext } from "../interactions/contexts/modal-context";
import { CustomIdRouter } from "../interactions/custom-id-router";
import { handleMessage } from "../interactions/handle-message";
import { interactionsContract } from "./contracts/interactions";
import { defineFeature } from "./define";

export interface ModalsFeatureAPI {
  /**
   * Handles an exact custom ID, or every ID matching a `createCustomId` template.
   * Exact IDs take precedence over templates.
   */
  modal<Params extends CustomIdParams = Record<never, never>>(
    customId: string | CustomId<Params>,
    run: (ctx: ModalInteractionContext<Params>) => void | Promise<void>,
  ): void;
}

type Handler = (
  ctx: ModalInteractionContext<CustomIdParams>,
) => void | Promise<void>;

export function modalsFeature() {
  return defineFeature({
    name: "modals",
    requires: [interactionsContract],
    create: ({ rest, router }): ModalsFeatureAPI => {
      const handlers = new CustomIdRouter<Handler>("modal");
      router.route(
        InteractionType.ModalSubmit,
        async (interaction, respond) => {
          const match = handlers.match(interaction.data.custom_id);
          const ctx = new ModalInteractionContext(
            interaction,
            rest,
            respond,
            match?.params,
          );
          await handleMessage(
            ctx,
            match ? () => match.handler(ctx) : undefined,
            router.handlingOptions(interaction),
          );
        },
      );
      return {
        modal(customId, run) {
          handlers.add(customId as string | CustomId, run as Handler);
        },
      };
    },
  });
}
