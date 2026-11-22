import type { components } from "../generated/discord-api";

type Schemas = components["schemas"];
type RawCommandData = Schemas["ApplicationCommandCreateRequest"];
type RawCommandOption = NonNullable<RawCommandData["options"]>[number];

/**
 * Discord locale keys for command localizations (`en-US`, not `en_US`).
 * @see https://discord.com/developers/docs/reference#locales
 */
export type LocaleKey = Schemas["AvailableLocalesEnum"];

/** Localized strings keyed by {@link LocaleKey}. */
export type LocalizationMap = Partial<Record<LocaleKey, string>> | null;

/** Narrow OpenAPI `{ [key: string]: string }` localization maps to locale keys. */
type RemapLocalizations<T> = {
  [K in keyof T]: K extends "name_localizations" | "description_localizations"
    ? LocalizationMap | Extract<T[K], undefined>
    : T[K] extends (infer Item)[] | null | undefined
      ? K extends "options" | "choices"
        ? RemapLocalizations<Item>[] | Extract<T[K], null | undefined>
        : T[K]
      : T[K];
};

export type CommandData = RemapLocalizations<RawCommandData>;
export type CommandOption = RemapLocalizations<RawCommandOption>;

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
