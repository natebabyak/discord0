import type { CommandInteractionContext } from "../interactions/contexts/command-context";
import type {
  CommandDefinition,
  ContextMenuCommandConfig,
  MenuInteraction,
  MenuType,
} from "./types";

export class ContextMenuCommand<Type extends MenuType> {
  constructor(readonly config: ContextMenuCommandConfig<Type>) {}

  handler(
    run: (args: {
      ctx: CommandInteractionContext<MenuInteraction<Type>>;
    }) => void | Promise<void>,
  ): CommandDefinition {
    return {
      kind: "command",
      data: structuredClone(this.config),
      execute: async (ctx) => {
        if (ctx.interaction.data.type !== this.config.type)
          throw new TypeError("Unexpected context menu command type");
        await run({
          ctx: ctx as CommandInteractionContext<MenuInteraction<Type>>,
        });
      },
    };
  }
}
