import { InteractionType } from "discord-api-types/v10";

import { ModalInteractionContext } from "../interactions/contexts/modal-context";
import { handleMessage } from "../interactions/handle-message";
import { interactionsContract } from "./contracts/interactions";
import { restContract } from "./contracts/rest";
import { defineFeature } from "./define-feature";

export interface ModalsFeatureAPI {
  modal(
    customId: string,
    run: (ctx: ModalInteractionContext) => void | Promise<void>,
  ): void;
}

export function modalsFeature() {
  return defineFeature({
    name: "modals",
    requires: [restContract, interactionsContract],
    create: ({ rest, router }) => {
      const handlers = new Map<
        string,
        (ctx: ModalInteractionContext) => void | Promise<void>
      >();
      router.route(
        InteractionType.ModalSubmit,
        async (interaction, respond) => {
          const ctx = new ModalInteractionContext(interaction, rest, respond);
          const handler = handlers.get(ctx.customId);
          await handleMessage(
            ctx,
            handler ? () => handler(ctx) : undefined,
            router.handlingOptions(interaction),
          );
        },
      );
      return {
        modal(
          customId: string,
          run: (ctx: ModalInteractionContext) => void | Promise<void>,
        ): void {
          if (handlers.has(customId))
            throw new Error(`Duplicate modal: ${customId}`);
          handlers.set(customId, run);
        },
      } satisfies ModalsFeatureAPI;
    },
  });
}
