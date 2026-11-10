import {
  type APIApplicationCommandInteraction,
  ApplicationCommandType,
} from "discord-api-types/v10";

import type { components } from "../generated/discord-api";
import type { AutocompleteContext } from "../interactions/contexts/autocomplete-context";
import type { CommandInteractionContext } from "../interactions/contexts/command-context";

export type CommandOption = NonNullable<
  components["schemas"]["ApplicationCommandCreateRequest"]["options"]
>[number];
export type CommandConfig = Omit<
  components["schemas"]["ApplicationCommandCreateRequest"],
  "options" | "type" | "description"
> & {
  description: string;
  type?: ApplicationCommandType.ChatInput;
};

export interface CommandDefinition {
  readonly kind: "command";
  readonly data: components["schemas"]["ApplicationCommandCreateRequest"];
  execute(
    ctx: CommandInteractionContext<APIApplicationCommandInteraction>,
  ): Promise<void>;
  autocomplete?: (ctx: AutocompleteContext) => void | Promise<void>;
}

export type MenuType =
  | ApplicationCommandType.User
  | ApplicationCommandType.Message;
export type ContextMenuCommandConfig<Type extends MenuType = MenuType> = Omit<
  components["schemas"]["ApplicationCommandCreateRequest"],
  "type" | "description" | "options"
> & { type: Type; description?: never };
export type MenuInteraction<Type extends MenuType> = Extract<
  APIApplicationCommandInteraction,
  { data: { type: Type } }
>;
