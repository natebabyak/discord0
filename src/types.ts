// ─── Snowflake ────────────────────────────────────────────────────────────────

/** Discord snowflake identifier represented as a string. */
export type Snowflake = string;

// ─── Enums ────────────────────────────────────────────────────────────────────

/** Discord application command type values. */
export const enum ApplicationCommandType {
  ChatInput = 1,
  User = 2,
  Message = 3,
}

/** Discord application command option type values. */
export const enum ApplicationCommandOptionType {
  SubCommand = 1,
  SubCommandGroup = 2,
  String = 3,
  Integer = 4,
  Boolean = 5,
  User = 6,
  Channel = 7,
  Role = 8,
  Mentionable = 9,
  Number = 10,
  Attachment = 11,
}

/** Top-level Discord interaction type values. */
export const enum InteractionType {
  Ping = 1,
  ApplicationCommand = 2,
  MessageComponent = 3,
  ApplicationCommandAutocomplete = 4,
  ModalSubmit = 5,
}

/** Allowed immediate/deferred interaction response payload types. */
export const enum InteractionResponseType {
  Pong = 1,
  ChannelMessageWithSource = 4,
  DeferredChannelMessageWithSource = 5,
  DeferredUpdateMessage = 6,
  UpdateMessage = 7,
  ApplicationCommandAutocompleteResult = 8,
  Modal = 9,
}

/** Bit flags used in message payloads. */
export const enum MessageFlags {
  Ephemeral = 1 << 6,
  SuppressEmbeds = 1 << 2,
}

/** Supported message component kinds used by this package. */
export const enum ComponentType {
  ActionRow = 1,
  Button = 2,
  StringSelect = 3,
}

/** Visual style values for button components. */
export const enum ButtonStyle {
  Primary = 1,
  Secondary = 2,
  Success = 3,
  Danger = 4,
  Link = 5,
}

/** Discord channel type values accepted by channel options. */
export const enum ChannelType {
  GuildText = 0,
  DM = 1,
  GuildVoice = 2,
  GroupDM = 3,
  GuildCategory = 4,
  GuildAnnouncement = 5,
  AnnouncementThread = 10,
  PublicThread = 11,
  PrivateThread = 12,
  GuildStageVoice = 13,
  GuildDirectory = 14,
  GuildForum = 15,
}

// ─── Application Command Definitions ─────────────────────────────────────────

/**
 * Fixed choice metadata for string/number command option definitions.
 */
export interface ApplicationCommandOptionChoice<
  T extends string | number = string | number,
> {
  name: string;
  name_localizations?: Record<string, string>;
  value: T;
}

interface BaseCommandOption {
  name: string;
  name_localizations?: Record<string, string>;
  description: string;
  description_localizations?: Record<string, string>;
}

/** Slash-command string option payload. */
export interface StringOption extends BaseCommandOption {
  type: ApplicationCommandOptionType.String;
  required?: boolean;
  choices?: ApplicationCommandOptionChoice<string>[];
  autocomplete?: boolean;
  min_length?: number;
  max_length?: number;
}

/** Slash-command integer option payload. */
export interface IntegerOption extends BaseCommandOption {
  type: ApplicationCommandOptionType.Integer;
  required?: boolean;
  choices?: ApplicationCommandOptionChoice<number>[];
  autocomplete?: boolean;
  min_value?: number;
  max_value?: number;
}

/** Slash-command floating-point number option payload. */
export interface NumberOption extends BaseCommandOption {
  type: ApplicationCommandOptionType.Number;
  required?: boolean;
  choices?: ApplicationCommandOptionChoice<number>[];
  autocomplete?: boolean;
  min_value?: number;
  max_value?: number;
}

/** Slash-command boolean option payload. */
export interface BooleanOption extends BaseCommandOption {
  type: ApplicationCommandOptionType.Boolean;
  required?: boolean;
}

/** Slash-command user option payload. */
export interface UserOption extends BaseCommandOption {
  type: ApplicationCommandOptionType.User;
  required?: boolean;
}

/** Slash-command channel option payload. */
export interface ChannelOption extends BaseCommandOption {
  type: ApplicationCommandOptionType.Channel;
  required?: boolean;
  channel_types?: ChannelType[];
}

/** Slash-command role option payload. */
export interface RoleOption extends BaseCommandOption {
  type: ApplicationCommandOptionType.Role;
  required?: boolean;
}

/** Slash-command mentionable option payload. */
export interface MentionableOption extends BaseCommandOption {
  type: ApplicationCommandOptionType.Mentionable;
  required?: boolean;
}

/** Slash-command attachment option payload. */
export interface AttachmentOption extends BaseCommandOption {
  type: ApplicationCommandOptionType.Attachment;
  required?: boolean;
}

/** Union of all slash-command leaf option payloads. */
export type LeafOption =
  | StringOption
  | IntegerOption
  | NumberOption
  | BooleanOption
  | UserOption
  | ChannelOption
  | RoleOption
  | MentionableOption
  | AttachmentOption;

/** Slash-command subcommand payload. */
export interface SubCommandOption extends BaseCommandOption {
  type: ApplicationCommandOptionType.SubCommand;
  options?: LeafOption[];
}

/** Slash-command subcommand group payload. */
export interface SubCommandGroupOption extends BaseCommandOption {
  type: ApplicationCommandOptionType.SubCommandGroup;
  options?: SubCommandOption[];
}

/** Union of all supported command option payloads. */
export type ApplicationCommandOption =
  | LeafOption
  | SubCommandOption
  | SubCommandGroupOption;

/** Discord chat-input command registration payload. */
export interface ApplicationCommandDefinition {
  name: string;
  name_localizations?: Record<string, string>;
  description: string;
  description_localizations?: Record<string, string>;
  type?: ApplicationCommandType.ChatInput;
  options?: ApplicationCommandOption[];
  default_member_permissions?: string | null;
  dm_permission?: boolean;
  nsfw?: boolean;
}

/** Discord user/message context menu command registration payload. */
export interface UserCommandDefinition {
  name: string;
  name_localizations?: Record<string, string>;
  type: ApplicationCommandType.User | ApplicationCommandType.Message;
  default_member_permissions?: string | null;
  dm_permission?: boolean;
}

/** Union of all command payloads accepted by command registration endpoints. */
export type AnyCommandDefinition =
  | ApplicationCommandDefinition
  | UserCommandDefinition;

// ─── Registered Command (includes id from Discord) ────────────────────────────

/** Discord command payload including server-assigned identifiers. */
export interface RegisteredCommand extends ApplicationCommandDefinition {
  id: Snowflake;
  application_id: Snowflake;
  guild_id?: Snowflake;
  version: Snowflake;
}

// ─── Interaction Payloads ─────────────────────────────────────────────────────

/** Minimal Discord user payload. */
export interface User {
  id: Snowflake;
  username: string;
  discriminator: string;
  global_name: string | null;
  avatar: string | null;
  bot?: boolean;
}

/** Guild member payload included on guild interactions. */
export interface Member {
  user?: User;
  nick?: string | null;
  roles: Snowflake[];
  joined_at: string;
  permissions?: string;
}

/** Attachment metadata payload resolved in interaction data. */
export interface Attachment {
  id: Snowflake;
  filename: string;
  size: number;
  url: string;
  proxy_url: string;
  content_type?: string;
  width?: number;
  height?: number;
}

/** Resolved interaction entities attached to command invocations. */
export interface ResolvedData {
  users?: Record<Snowflake, User>;
  members?: Record<Snowflake, Omit<Member, "user">>;
  roles?: Record<Snowflake, Role>;
  channels?: Record<Snowflake, PartialChannel>;
  attachments?: Record<Snowflake, Attachment>;
}

/** Discord role payload. */
export interface Role {
  id: Snowflake;
  name: string;
  color: number;
  hoist: boolean;
  position: number;
  permissions: string;
  managed: boolean;
  mentionable: boolean;
}

/** Reduced channel payload used in resolved interaction data. */
export interface PartialChannel {
  id: Snowflake;
  name?: string;
  type: ChannelType;
  permissions?: string;
}

// Typed option value shapes
export interface InteractionDataOptionBase {
  name: string;
}
/** Incoming string option value payload. */
export interface InteractionDataOptionString extends InteractionDataOptionBase {
  type: ApplicationCommandOptionType.String;
  value: string;
}
/** Incoming integer option value payload. */
export interface InteractionDataOptionInteger extends InteractionDataOptionBase {
  type: ApplicationCommandOptionType.Integer;
  value: number;
}
/** Incoming number option value payload. */
export interface InteractionDataOptionNumber extends InteractionDataOptionBase {
  type: ApplicationCommandOptionType.Number;
  value: number;
}
/** Incoming boolean option value payload. */
export interface InteractionDataOptionBoolean extends InteractionDataOptionBase {
  type: ApplicationCommandOptionType.Boolean;
  value: boolean;
}
/** Incoming snowflake option value payload. */
export interface InteractionDataOptionSnowflake extends InteractionDataOptionBase {
  type:
    | ApplicationCommandOptionType.User
    | ApplicationCommandOptionType.Channel
    | ApplicationCommandOptionType.Role
    | ApplicationCommandOptionType.Mentionable
    | ApplicationCommandOptionType.Attachment;
  value: Snowflake;
}
/** Incoming subcommand option payload. */
export interface InteractionDataOptionSubCommand extends InteractionDataOptionBase {
  type: ApplicationCommandOptionType.SubCommand;
  options?: AnyInteractionDataOption[];
}
/** Incoming subcommand group option payload. */
export interface InteractionDataOptionSubCommandGroup extends InteractionDataOptionBase {
  type: ApplicationCommandOptionType.SubCommandGroup;
  options?: InteractionDataOptionSubCommand[];
}

/** Union of all incoming interaction option payload shapes. */
export type AnyInteractionDataOption =
  | InteractionDataOptionString
  | InteractionDataOptionInteger
  | InteractionDataOptionNumber
  | InteractionDataOptionBoolean
  | InteractionDataOptionSnowflake
  | InteractionDataOptionSubCommand
  | InteractionDataOptionSubCommandGroup;

/** `data` object for application command interactions. */
export interface ApplicationCommandInteractionData {
  id: Snowflake;
  name: string;
  type: ApplicationCommandType;
  resolved?: ResolvedData;
  options?: AnyInteractionDataOption[];
  guild_id?: Snowflake;
  target_id?: Snowflake;
}

/** Common fields shared by all interaction payloads. */
export interface BaseInteraction {
  id: Snowflake;
  application_id: Snowflake;
  token: string;
  version: 1;
  guild_id?: Snowflake;
  channel_id?: Snowflake;
  member?: Member;
  user?: User;
  app_permissions?: string;
  locale?: string;
  guild_locale?: string;
}

/** Discord ping interaction payload. */
export interface PingInteraction extends BaseInteraction {
  type: InteractionType.Ping;
}

/** Discord slash/context command interaction payload. */
export interface ApplicationCommandInteraction extends BaseInteraction {
  type: InteractionType.ApplicationCommand;
  data: ApplicationCommandInteractionData;
}

/** `data` object for message component interactions. */
export interface MessageComponentInteractionData {
  custom_id: string;
  component_type: ComponentType;
  values?: string[];
}

/** Discord message component interaction payload. */
export interface MessageComponentInteraction extends BaseInteraction {
  type: InteractionType.MessageComponent;
  data: MessageComponentInteractionData;
}

/** Union of interaction payloads currently handled by the framework. */
export type AnyInteraction =
  | PingInteraction
  | ApplicationCommandInteraction
  | MessageComponentInteraction;

// ─── Interaction Response ─────────────────────────────────────────────────────

/** Embed field object payload. */
export interface EmbedField {
  name: string;
  value: string;
  inline?: boolean;
}

/** Embed footer payload. */
export interface EmbedFooter {
  text: string;
  icon_url?: string;
}

/** Embed author payload. */
export interface EmbedAuthor {
  name: string;
  url?: string;
  icon_url?: string;
}

/** Embed image payload. */
export interface EmbedImage {
  url: string;
}

/** Discord embed payload shape. */
export interface Embed {
  title?: string;
  description?: string;
  url?: string;
  timestamp?: string;
  color?: number;
  footer?: EmbedFooter;
  image?: EmbedImage;
  thumbnail?: EmbedImage;
  author?: EmbedAuthor;
  fields?: EmbedField[];
}

/** Message data for interaction responses and follow-ups. */
export interface MessageResponseData {
  tts?: boolean;
  content?: string;
  embeds?: Embed[];
  components?: ActionRowComponent[];
  flags?: MessageFlags | number;
  allowed_mentions?: {
    parse?: Array<"roles" | "users" | "everyone">;
    roles?: Snowflake[];
    users?: Snowflake[];
    replied_user?: boolean;
  };
}

/** Discord button component payload. */
export interface ButtonComponent {
  type: ComponentType.Button;
  style: ButtonStyle;
  custom_id?: string;
  label?: string;
  emoji?: { id?: Snowflake; name?: string; animated?: boolean };
  disabled?: boolean;
  url?: string;
}

/** Discord action-row component payload with button children. */
export interface ActionRowComponent {
  type: ComponentType.ActionRow;
  components: ButtonComponent[];
}

/** Top-level interaction response payload. */
export interface InteractionResponse {
  type: InteractionResponseType;
  data?: MessageResponseData;
}

// ─── REST types ───────────────────────────────────────────────────────────────

/** Error payload returned by Discord REST APIs. */
export interface RESTError {
  code: number;
  message: string;
  errors?: Record<string, unknown>;
}
