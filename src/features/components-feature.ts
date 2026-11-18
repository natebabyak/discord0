import { InteractionType } from "discord-api-types/v10";

import type { CustomId, CustomIdParams } from "../components/custom-id";
import { ComponentInteractionContext } from "../interactions/contexts/component-context";
import { CustomIdRouter } from "../interactions/custom-id-router";
import { handleMessage } from "../interactions/handle-message";
import { interactionsContract } from "./contracts/interactions";
import { defineFeature } from "./define";

export interface ComponentsFeatureAPI {
  /**
   * Handles an exact custom ID, or every ID matching a `createCustomId` template.
   * Exact IDs take precedence over templates.
   */
  component<Params extends CustomIdParams = Record<never, never>>(
    customId: string | CustomId<Params>,
    run: (ctx: ComponentInteractionContext<Params>) => void | Promise<void>,
  ): void;
}

type Handler = (
  ctx: ComponentInteractionContext<CustomIdParams>,
) => void | Promise<void>;

export function componentsFeature() {
  return defineFeature({
    name: "components",
    requires: [interactionsContract],
    create: ({ rest, router }): ComponentsFeatureAPI => {
      const handlers = new CustomIdRouter<Handler>("component");
      router.route(
        InteractionType.MessageComponent,
        async (interaction, respond) => {
          const match = handlers.match(interaction.data.custom_id);
          const ctx = new ComponentInteractionContext(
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
        component(customId, run) {
          handlers.add(customId as string | CustomId, run as Handler);
        },
      };
    },
  });
}
