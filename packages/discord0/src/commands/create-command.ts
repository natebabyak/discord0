import { ApplicationCommandType } from "discord-api-types/v10";

import { Command } from "./command";
import { ContextMenuCommand } from "./context-menu-command";
import type {
  CommandConfig,
  ContextMenuCommandConfig,
  MenuType,
} from "./types";

export function createCommand(config: CommandConfig): Command;
export function createCommand<const Type extends MenuType>(
  config: ContextMenuCommandConfig<Type>,
): ContextMenuCommand<Type>;
export function createCommand(
  config: CommandConfig | ContextMenuCommandConfig,
): Command | ContextMenuCommand<MenuType> {
  if (
    config.type === ApplicationCommandType.User ||
    config.type === ApplicationCommandType.Message
  )
    return new ContextMenuCommand(structuredClone(config));
  if (typeof config.description !== "string")
    throw new TypeError("Chat input commands require a description");
  return Command.create({
    ...config,
    type: ApplicationCommandType.ChatInput,
    description: config.description,
  });
}
