import {
  type APIApplicationCommandAutocompleteInteraction,
  type APIApplicationCommandInteractionDataOption,
  type APIChatInputApplicationCommandInteraction,
  type APIEntitlement,
  type APIGuildMember,
  type APIMessage,
  type APIMessageComponentInteraction,
  type APIModalSubmitInteraction,
  type APIUser,
  ApplicationCommandOptionType,
  ApplicationCommandType,
  ChannelType,
  ComponentType,
  InteractionType,
  Locale,
  MessageType,
} from "discord-api-types/v10";

import type { CommandData, CommandOption } from "../commands/types";
import { Discord0Error } from "../errors";

/** IDs the builders use unless told otherwise. */
export const testIds = {
  application: "100000000000000001",
  user: "100000000000000002",
  channel: "100000000000000003",
  guild: "100000000000000004",
} as const;

/** Who sends a test interaction, and where. Every field is optional. */
export interface InteractionInit {
  /** Fields merged onto the default test user. */
  user?: Partial<APIUser>;
  /** Sends the interaction from this server, with the user as a member. */
  guildId?: string;
  /** Fields merged onto the member in a server interaction. */
  member?: Partial<Omit<APIGuildMember, "user">> & { permissions?: string };
  channelId?: string;
  applicationId?: string;
  locale?: `${Locale}`;
  /** The guild's preferred locale (default: English US when `guildId` is set). */
  guildLocale?: `${Locale}`;
  /** Entitlements for the invoking user (default: none). */
  entitlements?: APIEntitlement[];
  /** The app's permissions in the channel (default: `"0"`). */
  appPermissions?: string;
}

/** A slash command option value, as a user would type or pick it. */
export type OptionValue = string | number | boolean;

/** Anything with command definitions, such as a `Discord` app. */
export interface HasCommands {
  readonly commands: readonly CommandData[];
}

let sequence = 0;

/** A fresh, increasing snowflake, so every test interaction is unique. */
export function snowflake(): string {
  sequence += 1;
  return (200000000000000000n + BigInt(sequence)).toString();
}

function envelope(init: InteractionInit) {
  const id = snowflake();
  const user: APIUser = {
    id: testIds.user,
    username: "tester",
    discriminator: "0",
    global_name: "Tester",
    avatar: null,
    ...init.user,
  };
  const channelId = init.channelId ?? testIds.channel;
  const common = {
    id,
    application_id: init.applicationId ?? testIds.application,
    token: `test-token-${id}`,
    version: 1 as const,
    app_permissions: init.appPermissions ?? "0",
    locale: (init.locale ?? Locale.EnglishUS) as Locale,
    entitlements: init.entitlements ?? [],
    authorizing_integration_owners: {},
    attachment_size_limit: 10_485_760,
    channel_id: channelId,
  };
  if (init.guildId === undefined)
    return {
      ...common,
      user,
      channel: { id: channelId, type: ChannelType.DM as const },
    };
  const member: APIGuildMember & { permissions: string } = {
    user,
    roles: [],
    joined_at: "2026-01-01T00:00:00.000Z",
    deaf: false,
    mute: false,
    flags: 0,
    permissions: "0",
    ...init.member,
  };
  return {
    ...common,
    guild_id: init.guildId,
    guild_locale: (init.guildLocale ?? Locale.EnglishUS) as Locale,
    member,
    channel: { id: channelId, type: ChannelType.GuildText as const },
  };
}

/** A message the bot sent earlier, for components to be attached to. */
export function testMessage(fields: Partial<APIMessage> = {}): APIMessage {
  return {
    id: snowflake(),
    channel_id: testIds.channel,
    author: {
      id: testIds.application,
      username: "bot",
      discriminator: "0",
      global_name: null,
      avatar: null,
      bot: true,
    },
    content: "",
    timestamp: "2026-01-01T00:00:00.000Z",
    edited_timestamp: null,
    tts: false,
    mention_everyone: false,
    mentions: [],
    mention_roles: [],
    attachments: [],
    embeds: [],
    pinned: false,
    type: MessageType.Default,
    ...fields,
  };
}

const nested = (type: number) =>
  type === ApplicationCommandOptionType.Subcommand ||
  type === ApplicationCommandOptionType.SubcommandGroup;

/** Turns `"ticket open"` and option values into the options Discord sends. */
function commandOptions(
  app: HasCommands,
  path: string,
  values: Record<string, OptionValue>,
  focused?: string,
): { name: string; options: APIApplicationCommandInteractionDataOption[] } {
  const [name = "", ...rest] = path.trim().split(/\s+/);
  const command = app.commands.find(
    (candidate) =>
      candidate.name === name &&
      (candidate.type ?? ApplicationCommandType.ChatInput) ===
        ApplicationCommandType.ChatInput,
  );
  if (!command)
    throw new Discord0Error(
      "INVALID_TEST_INPUT",
      `The app has no slash command /${name}`,
      {
        fix: `Use one of the app's slash commands: ${
          app.commands
            .filter(
              (candidate) =>
                (candidate.type ?? ApplicationCommandType.ChatInput) ===
                ApplicationCommandType.ChatInput,
            )
            .map((candidate) => `/${candidate.name}`)
            .join(", ") || "none yet"
        }.`,
      },
    );
  const chain: CommandOption[] = [];
  let definitions = command.options ?? [];
  for (const part of rest) {
    const next = definitions.find(
      (option) => option.name === part && nested(option.type),
    );
    if (!next)
      throw new Discord0Error(
        "INVALID_TEST_INPUT",
        `/${name} has no subcommand ${JSON.stringify(part)}`,
        {
          fix: `Use one of: ${definitions
            .filter((option) => nested(option.type))
            .map((option) => option.name)
            .join(", ")}.`,
        },
      );
    chain.push(next);
    definitions = ("options" in next ? next.options : undefined) ?? [];
  }
  const leaf = definitions.find((option) => nested(option.type));
  if (leaf)
    throw new Discord0Error(
      "INVALID_TEST_INPUT",
      `/${path.trim()} has subcommands; name one, such as "${path.trim()} ${leaf.name}"`,
    );
  if (focused !== undefined && !Object.hasOwn(values, focused))
    throw new Discord0Error(
      "INVALID_TEST_INPUT",
      `Give the focused option ${focused} a value`,
      {
        fix: `Include ${focused} in the options, holding what the user has typed so far: { ${focused}: "par" }.`,
      },
    );
  let options: APIApplicationCommandInteractionDataOption[] = Object.entries(
    values,
  ).map(([key, value]) => {
    const definition = definitions.find((option) => option.name === key);
    if (!definition)
      throw new Discord0Error(
        "INVALID_TEST_INPUT",
        `/${path.trim()} has no option ${JSON.stringify(key)}`,
        {
          fix: `Use the command's options: ${
            definitions.map((option) => option.name).join(", ") || "it has none"
          }.`,
        },
      );
    return {
      name: key,
      type: definition.type,
      value,
      ...(key === focused ? { focused: true } : {}),
    } as APIApplicationCommandInteractionDataOption;
  });
  for (const group of chain.reverse())
    options = [
      {
        name: group.name,
        type: group.type,
        options,
      } as APIApplicationCommandInteractionDataOption,
    ];
  return { name, options };
}

/**
 * A slash command interaction. Name a subcommand by its path, such as
 * `"ticket open"`; option types come from the app's command definitions.
 *
 * ```ts
 * buildCommand(app, "choose", { choice: "rock" });
 * ```
 */
export function buildCommand(
  app: HasCommands,
  path: string,
  values: Record<string, OptionValue> = {},
  init: InteractionInit = {},
): APIChatInputApplicationCommandInteraction {
  const { name, options } = commandOptions(app, path, values);
  const base = envelope(init);
  return {
    ...base,
    type: InteractionType.ApplicationCommand,
    data: {
      id: snowflake(),
      type: ApplicationCommandType.ChatInput,
      name,
      options,
      ...("guild_id" in base ? { guild_id: base.guild_id } : {}),
    },
  } as APIChatInputApplicationCommandInteraction;
}

/**
 * An autocomplete interaction while the user types into `focused`. Other
 * values are options the user already filled in.
 *
 * ```ts
 * buildAutocomplete(app, "search", { query: "ap" }, "query");
 * ```
 */
export function buildAutocomplete(
  app: HasCommands,
  path: string,
  values: Record<string, OptionValue>,
  focused: string,
  init: InteractionInit = {},
): APIApplicationCommandAutocompleteInteraction {
  const { name, options } = commandOptions(app, path, values, focused);
  const base = envelope(init);
  return {
    ...base,
    type: InteractionType.ApplicationCommandAutocomplete,
    data: {
      id: snowflake(),
      type: ApplicationCommandType.ChatInput,
      name,
      options,
      ...("guild_id" in base ? { guild_id: base.guild_id } : {}),
    },
  } as APIApplicationCommandAutocompleteInteraction;
}

export interface ComponentInit extends InteractionInit {
  /** Selected values; a select menu sends them (default type: string select). */
  values?: string[];
  /** The component type (default: button, or string select with `values`). */
  componentType?: ComponentType;
  /** The message the component is on (default: an empty message from the bot). */
  message?: APIMessage;
}

/**
 * A button click or select menu choice on a component with `customId`.
 *
 * ```ts
 * buildComponent("approve:42");
 * buildComponent("color", { values: ["red"] });
 * ```
 */
export function buildComponent(
  customId: string,
  init: ComponentInit = {},
): APIMessageComponentInteraction {
  const base = envelope(init);
  const componentType =
    init.componentType ??
    (init.values ? ComponentType.StringSelect : ComponentType.Button);
  return {
    ...base,
    type: InteractionType.MessageComponent,
    message: init.message ?? testMessage({ channel_id: base.channel_id }),
    data: {
      custom_id: customId,
      component_type: componentType,
      ...(componentType === ComponentType.Button
        ? {}
        : { values: init.values ?? [] }),
    },
  } as APIMessageComponentInteraction;
}

export interface ModalSubmitInit extends InteractionInit {
  /** The message the modal was opened from, needed for `c.update()`. */
  message?: APIMessage;
}

/**
 * A modal submission. `fields` maps each text input's custom ID to what the
 * user typed.
 *
 * ```ts
 * buildModalSubmit("feedback", { comment: "Great bot" });
 * ```
 */
export function buildModalSubmit(
  customId: string,
  fields: Record<string, string> = {},
  init: ModalSubmitInit = {},
): APIModalSubmitInteraction {
  return {
    ...envelope(init),
    type: InteractionType.ModalSubmit,
    ...(init.message ? { message: init.message } : {}),
    data: {
      custom_id: customId,
      components: Object.entries(fields).map(([id, value], index) => ({
        type: ComponentType.Label,
        id: index + 1,
        component: {
          type: ComponentType.TextInput,
          id: index + 100,
          custom_id: id,
          value,
        },
      })),
    },
  } as APIModalSubmitInteraction;
}
