import { InteractionType } from "discord-api-types/v10";

import { ComponentInteractionContext } from "../interactions/contexts/component-context";
import { handleMessage } from "../interactions/handle-message";
import { interactionsContract } from "./contracts/interactions";
import { restContract } from "./contracts/rest";
import { defineFeature } from "./define-feature";

export interface ComponentsFeatureAPI {
  component(
    customId: string,
    run: (ctx: ComponentInteractionContext) => void | Promise<void>,
  ): void;
}

export function componentsFeature() {
  return defineFeature({
    name: "components",
    requires: [restContract, interactionsContract],
    create: ({ rest, router }) => {
      const handlers = new Map<
        string,
        (ctx: ComponentInteractionContext) => void | Promise<void>
      >();
      router.route(
        InteractionType.MessageComponent,
        async (interaction, respond) => {
          const ctx = new ComponentInteractionContext(
            interaction,
            rest,
            respond,
          );
          const handler = handlers.get(ctx.customId);
          await handleMessage(
            ctx,
            handler ? () => handler(ctx) : undefined,
            router.handlingOptions(interaction),
          );
        },
      );
      return {
        component(
          customId: string,
          run: (ctx: ComponentInteractionContext) => void | Promise<void>,
        ): void {
          if (handlers.has(customId))
            throw new Error(`Duplicate component: ${customId}`);
          handlers.set(customId, run);
        },
      } satisfies ComponentsFeatureAPI;
    },
  });
}
