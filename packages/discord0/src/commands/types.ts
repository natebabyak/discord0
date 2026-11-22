import type { components } from "../generated/discord-api";

export type CommandData =
  components["schemas"]["ApplicationCommandCreateRequest"];
export type CommandOption = NonNullable<CommandData["options"]>[number];

/** A slash command definition; `type` is always chat input. */
export type CommandConfig<
  Options extends readonly CommandOption[] = readonly CommandOption[],
> = Omit<CommandData, "options" | "type" | "description"> & {
  description: string;
  options?: Options;
};

/** A user or message context menu definition. */
export type ContextMenuConfig = Omit<
  CommandData,
  "type" | "description" | "options"
>;

/**
 * The command a sub-app mounts under with `route(config, subApp)`. Its
 * options come from the sub-app's commands, which become subcommands.
 */
export type RouteConfig = Omit<
  CommandData,
  "options" | "type" | "description"
> & {
  description: string;
};
