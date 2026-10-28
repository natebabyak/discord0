import { InteractionType } from "discord-api-types/v10";

import { ComponentInteractionContext } from "../interactions/contexts/component-context";
import { handleMessage } from "../interactions/handle-message";
import { interactionsContract } from "./contracts/interactions";
import { defineFeature } from "./define";

export interface ComponentsFeatureAPI {
  component(
    customId: string,
    run: (ctx: ComponentInteractionContext) => void | Promise<void>,
  ): void;
}

export function componentsFeature() {
  return defineFeature({
    name: "components",
    requires: [interactionsContract],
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
