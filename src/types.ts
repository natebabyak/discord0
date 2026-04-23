// ─── Snowflake ────────────────────────────────────────────────────────────────

export type Snowflake = string;

// ─── Enums ────────────────────────────────────────────────────────────────────

export const enum ApplicationCommandType {
  ChatInput = 1,
  User = 2,
  Message = 3,
}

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

export const enum InteractionType {
  Ping = 1,
  ApplicationCommand = 2,
  MessageComponent = 3,
  ApplicationCommandAutocomplete = 4,
  ModalSubmit = 5,
}

export const enum InteractionResponseType {
  Pong = 1,
  ChannelMessageWithSource = 4,
  DeferredChannelMessageWithSource = 5,
  DeferredUpdateMessage = 6,
  UpdateMessage = 7,
  ApplicationCommandAutocompleteResult = 8,
  Modal = 9,
}

export const enum MessageFlags {
  Ephemeral = 1 << 6,
  SuppressEmbeds = 1 << 2,
}

export const enum ComponentType {
  ActionRow = 1,
  Button = 2,
  StringSelect = 3,
}

export const enum ButtonStyle {
  Primary = 1,
  Secondary = 2,
  Success = 3,
  Danger = 4,
  Link = 5,
}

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

export interface StringOption extends BaseCommandOption {
  type: ApplicationCommandOptionType.String;
  required?: boolean;
  choices?: ApplicationCommandOptionChoice<string>[];
  autocomplete?: boolean;
  min_length?: number;
  max_length?: number;
}

export interface IntegerOption extends BaseCommandOption {
  type: ApplicationCommandOptionType.Integer;
  required?: boolean;
  choices?: ApplicationCommandOptionChoice<number>[];
  autocomplete?: boolean;
  min_value?: number;
  max_value?: number;
}

export interface NumberOption extends BaseCommandOption {
  type: ApplicationCommandOptionType.Number;
  required?: boolean;
  choices?: ApplicationCommandOptionChoice<number>[];
  autocomplete?: boolean;
  min_value?: number;
  max_value?: number;
}

export interface BooleanOption extends BaseCommandOption {
  type: ApplicationCommandOptionType.Boolean;
  required?: boolean;
}

export interface UserOption extends BaseCommandOption {
  type: ApplicationCommandOptionType.User;
  required?: boolean;
}

export interface ChannelOption extends BaseCommandOption {
  type: ApplicationCommandOptionType.Channel;
  required?: boolean;
  channel_types?: ChannelType[];
}

export interface RoleOption extends BaseCommandOption {
  type: ApplicationCommandOptionType.Role;
  required?: boolean;
}

export interface MentionableOption extends BaseCommandOption {
  type: ApplicationCommandOptionType.Mentionable;
  required?: boolean;
}

export interface AttachmentOption extends BaseCommandOption {
  type: ApplicationCommandOptionType.Attachment;
  required?: boolean;
}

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

export interface SubCommandOption extends BaseCommandOption {
  type: ApplicationCommandOptionType.SubCommand;
  options?: LeafOption[];
}

export interface SubCommandGroupOption extends BaseCommandOption {
  type: ApplicationCommandOptionType.SubCommandGroup;
  options?: SubCommandOption[];
}

export type ApplicationCommandOption =
  | LeafOption
  | SubCommandOption
  | SubCommandGroupOption;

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

export interface UserCommandDefinition {
  name: string;
  name_localizations?: Record<string, string>;
  type: ApplicationCommandType.User | ApplicationCommandType.Message;
  default_member_permissions?: string | null;
  dm_permission?: boolean;
}

export type AnyCommandDefinition =
  | ApplicationCommandDefinition
  | UserCommandDefinition;

// ─── Registered Command (includes id from Discord) ────────────────────────────

export interface RegisteredCommand extends ApplicationCommandDefinition {
  id: Snowflake;
  application_id: Snowflake;
  guild_id?: Snowflake;
  version: Snowflake;
}

// ─── Interaction Payloads ─────────────────────────────────────────────────────

export interface User {
  id: Snowflake;
  username: string;
  discriminator: string;
  global_name: string | null;
  avatar: string | null;
  bot?: boolean;
}

export interface Member {
  user?: User;
  nick?: string | null;
  roles: Snowflake[];
  joined_at: string;
  permissions?: string;
}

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

export interface ResolvedData {
  users?: Record<Snowflake, User>;
  members?: Record<Snowflake, Omit<Member, "user">>;
  roles?: Record<Snowflake, Role>;
  channels?: Record<Snowflake, PartialChannel>;
  attachments?: Record<Snowflake, Attachment>;
}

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
export interface InteractionDataOptionString extends InteractionDataOptionBase {
  type: ApplicationCommandOptionType.String;
  value: string;
}
export interface InteractionDataOptionInteger extends InteractionDataOptionBase {
  type: ApplicationCommandOptionType.Integer;
  value: number;
}
export interface InteractionDataOptionNumber extends InteractionDataOptionBase {
  type: ApplicationCommandOptionType.Number;
  value: number;
}
export interface InteractionDataOptionBoolean extends InteractionDataOptionBase {
  type: ApplicationCommandOptionType.Boolean;
  value: boolean;
}
export interface InteractionDataOptionSnowflake extends InteractionDataOptionBase {
  type:
    | ApplicationCommandOptionType.User
    | ApplicationCommandOptionType.Channel
    | ApplicationCommandOptionType.Role
    | ApplicationCommandOptionType.Mentionable
    | ApplicationCommandOptionType.Attachment;
  value: Snowflake;
}
export interface InteractionDataOptionSubCommand extends InteractionDataOptionBase {
  type: ApplicationCommandOptionType.SubCommand;
  options?: AnyInteractionDataOption[];
}
export interface InteractionDataOptionSubCommandGroup extends InteractionDataOptionBase {
  type: ApplicationCommandOptionType.SubCommandGroup;
  options?: InteractionDataOptionSubCommand[];
}

export type AnyInteractionDataOption =
  | InteractionDataOptionString
  | InteractionDataOptionInteger
  | InteractionDataOptionNumber
  | InteractionDataOptionBoolean
  | InteractionDataOptionSnowflake
  | InteractionDataOptionSubCommand
  | InteractionDataOptionSubCommandGroup;

export interface ApplicationCommandInteractionData {
  id: Snowflake;
  name: string;
  type: ApplicationCommandType;
  resolved?: ResolvedData;
  options?: AnyInteractionDataOption[];
  guild_id?: Snowflake;
  target_id?: Snowflake;
}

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

export interface PingInteraction extends BaseInteraction {
  type: InteractionType.Ping;
}

export interface ApplicationCommandInteraction extends BaseInteraction {
  type: InteractionType.ApplicationCommand;
  data: ApplicationCommandInteractionData;
}

export interface MessageComponentInteractionData {
  custom_id: string;
  component_type: ComponentType;
  values?: string[];
}

export interface MessageComponentInteraction extends BaseInteraction {
  type: InteractionType.MessageComponent;
  data: MessageComponentInteractionData;
}

export type AnyInteraction =
  | PingInteraction
  | ApplicationCommandInteraction
  | MessageComponentInteraction;

// ─── Interaction Response ─────────────────────────────────────────────────────

export interface EmbedField {
  name: string;
  value: string;
  inline?: boolean;
}

export interface EmbedFooter {
  text: string;
  icon_url?: string;
}

export interface EmbedAuthor {
  name: string;
  url?: string;
  icon_url?: string;
}

export interface EmbedImage {
  url: string;
}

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

export interface ButtonComponent {
  type: ComponentType.Button;
  style: ButtonStyle;
  custom_id?: string;
  label?: string;
  emoji?: { id?: Snowflake; name?: string; animated?: boolean };
  disabled?: boolean;
  url?: string;
}

export interface ActionRowComponent {
  type: ComponentType.ActionRow;
  components: ButtonComponent[];
}

export interface InteractionResponse {
  type: InteractionResponseType;
  data?: MessageResponseData;
}

// ─── REST types ───────────────────────────────────────────────────────────────

export interface RESTError {
  code: number;
  message: string;
  errors?: Record<string, unknown>;
}
