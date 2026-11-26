import type { components } from "../generated/discord-api";

type Schemas = components["schemas"];
type RawCommandData = Schemas["ApplicationCommandCreateRequest"];
type RawCommandOption = NonNullable<RawCommandData["options"]>[number];

/**
 * Discord locale keys for command localizations (`"en-US"`, not `"en_US"`).
 *
 * @example
 * ```ts
 * import type { LocaleKey, LocalizationMap } from "discord0";
 *
 * const labels: LocalizationMap = { "en-US": "ping", fr: "ping" };
 * const locale: LocaleKey = "en-US";
 * ```
 *
 * @see [Discord locales reference](https://discord.com/developers/docs/reference#locales)
 */
export type LocaleKey = Schemas["AvailableLocalesEnum"];

/**
 * Map of localized strings keyed by {@link LocaleKey}, used for
 * `name_localizations` and `description_localizations` on commands and options.
 *
 * @example
 * ```ts
 * import type { LocalizationMap } from "discord0";
 *
 * const descriptions: LocalizationMap = {
 *   "en-US": "Replies with Pong!",
 *   fr: "Répond avec Pong !",
 * };
 * ```
 *
 * @see [Localization in Discord's documentation](https://discord.com/developers/docs/interactions/application-commands#localization)
 */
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

/**
 * Serialized Discord application command definition exposed on `app.commands`
 * and synced to Discord by `discord0 sync`.
 *
 * @see [CLI reference](https://discord0.babyak.dev/reference/cli/#sync)
 */
export type CommandData = RemapLocalizations<RawCommandData>;

/**
 * One option definition inside a slash command's `options` array.
 *
 * @example
 * ```ts
 * import { ApplicationCommandOptionType, type CommandOption } from "discord0";
 *
 * const option: CommandOption = {
 *   type: ApplicationCommandOptionType.String,
 *   name: "query",
 *   description: "Search term",
 *   required: true,
 * };
 * ```
 *
 * @see [Option structure in Discord's documentation](https://discord.com/developers/docs/interactions/application-commands#application-command-object-application-command-option-structure)
 */
export type CommandOption = RemapLocalizations<RawCommandOption>;

/**
 * Slash command definition passed to `app.command(config, handler)`. Define
 * `options` inline or with `as const` so `c.options` gets their types.
 *
 * @example
 * ```ts
 * import { ApplicationCommandOptionType, type CommandConfig } from "discord0";
 *
 * const roll = {
 *   name: "roll",
 *   description: "Roll a die",
 *   options: [
 *     { type: ApplicationCommandOptionType.Integer, name: "sides", description: "Sides", required: true },
 *   ],
 * } as const satisfies CommandConfig;
 * ```
 *
 * @see [Application commands in Discord's documentation](https://discord.com/developers/docs/interactions/application-commands)
 */
export type CommandConfig<
  Options extends readonly CommandOption[] = readonly CommandOption[],
> = Omit<CommandData, "options" | "type" | "description"> & {
  description: string;
  options?: Options;
};

/**
 * User or message context menu definition passed to `app.user()` or `app.message()`.
 *
 * @example
 * ```ts
 * import type { ContextMenuConfig } from "discord0";
 *
 * const config: ContextMenuConfig = { name: "User Info" };
 * app.user(config, (c) => c.replyEphemeral(c.interaction.data.target_id));
 * ```
 *
 * @see [Context menu commands in Discord's documentation](https://discord.com/developers/docs/interactions/application-commands#user-commands)
 */
export type ContextMenuConfig = Omit<
  CommandData,
  "type" | "description" | "options"
>;

/**
 * Top-level command configuration when mounting a sub-app with
 * `app.route(config, subApp)`. Its options are derived from the sub-app's commands.
 *
 * @example
 * ```ts
 * import type { RouteConfig } from "discord0";
 *
 * const mod: RouteConfig = {
 *   name: "mod",
 *   description: "Moderation commands",
 *   default_member_permissions: 8,
 * };
 * app.route(mod, moderationApp);
 * ```
 *
 * @see [Organizing features with sub-apps](https://discord0.babyak.dev/guides/features/)
 */
export type RouteConfig = Omit<
  CommandData,
  "options" | "type" | "description"
> & {
  description: string;
};
