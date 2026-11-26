import {
  ButtonStyle,
  ComponentType,
  MessageFlags,
} from "discord-api-types/v10";

import { Discord0Error } from "../errors";
import type { components } from "../generated/discord-api";
import type { MessageData } from "../interactions/types";
import {
  validateComponent,
  validateMessageComponents,
} from "./validate-components";

type Schemas = components["schemas"];

/** Top-level message component union accepted in `components` arrays. @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference) */
export type MessageComponent = NonNullable<MessageData["components"]>[number];
/** Discord Action Row component returned by {@link createActionRow}. @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference) */
export type ActionRowComponent = Schemas["ActionRowComponentForMessageRequest"];
/** Discord Button component returned by {@link createButton}. @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference) */
export type ButtonComponent = Schemas["ButtonComponentForMessageRequest"];
/** Union of the Discord select menu components. @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference) */
export type SelectComponent = Exclude<
  ActionRowComponent["components"][number],
  ButtonComponent
>;
/** Discord Components v2 Text Display returned by {@link createTextDisplay}. @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference) */
export type TextDisplayComponent =
  Schemas["TextDisplayComponentForMessageRequest"];
/** Discord Components v2 Section returned by {@link createSection}. @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference) */
export type SectionComponent = Schemas["SectionComponentForMessageRequest"];
/** Discord Components v2 Container returned by {@link createContainer}. @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference) */
export type ContainerComponent = Schemas["ContainerComponentForMessageRequest"];
/** Discord Components v2 Thumbnail returned by {@link createThumbnail}. @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference) */
export type ThumbnailComponent = Schemas["ThumbnailComponentForMessageRequest"];
/** Discord Components v2 Media Gallery returned by {@link createMediaGallery}. @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference) */
export type MediaGalleryComponent =
  Schemas["MediaGalleryComponentForMessageRequest"];
/** Single item inside a {@link MediaGalleryComponent}. @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference) */
export type MediaGalleryItem = MediaGalleryComponent["items"][number];
/** Discord Components v2 File component returned by {@link createFile}. @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference) */
export type FileComponent = Schemas["FileComponentForMessageRequest"];
/** Discord Components v2 Separator returned by {@link createSeparator}. @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference) */
export type SeparatorComponent = Schemas["SeparatorComponentForMessageRequest"];

type Options<T, Keys extends keyof T = never> = Omit<T, "type" | Keys>;
type ButtonAppearance = Pick<
  ButtonComponent,
  "id" | "disabled" | "label" | "emoji"
>;

/**
 * Options accepted by {@link createButton}: an interactive button
 * (`custom_id`), a link button (`style: ButtonStyle.Link` and `url`), or a
 * premium button (`style: ButtonStyle.Premium` and `sku_id`).
 *
 * @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference)
 */
export type ButtonOptions =
  | (ButtonAppearance & {
      custom_id: string;
      style?:
        | ButtonStyle.Primary
        | ButtonStyle.Secondary
        | ButtonStyle.Success
        | ButtonStyle.Danger;
      url?: never;
      sku_id?: never;
    })
  | (ButtonAppearance & {
      style: ButtonStyle.Link;
      url: string;
      custom_id?: never;
      sku_id?: never;
    })
  | (Pick<ButtonComponent, "id" | "disabled"> & {
      style: ButtonStyle.Premium;
      sku_id: string;
      custom_id?: never;
      url?: never;
      label?: never;
      emoji?: never;
    });

/**
 * Extra message options accepted by {@link createComponentMessage}. It leaves
 * out the fields Components v2 messages can't have: `content`, `embeds`,
 * `poll`, `stickers`, and `sticker_ids`.
 *
 * @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference)
 */
export type ComponentMessageOptions = Omit<
  MessageData,
  "components" | "content" | "embeds" | "poll"
> & {
  content?: never;
  embeds?: never;
  poll?: never;
  stickers?: never;
  sticker_ids?: never;
};

/**
 * Validated Components v2 message payload returned by
 * {@link createComponentMessage}, with `MessageFlags.IsComponentsV2` set.
 *
 * @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference)
 */
export type ComponentMessageData = ComponentMessageOptions & {
  components: MessageComponent[];
  flags: number;
};

function copy<
  T extends
    | MessageComponent
    | ButtonComponent
    | SelectComponent
    | ThumbnailComponent,
>(component: T): T {
  validateComponent(component);
  return structuredClone(component);
}

/**
 * Builds a Components v2 message, with `MessageFlags.IsComponentsV2` set, for
 * replies, updates, follow-ups, or `c.send()`. Throws `INVALID_COMPONENT` when
 * `options` sets a classic message field, or when the components break
 * Discord's limits: 1 to 40 components counting nested ones, 4000 text
 * display characters in all, and unique `id` and `custom_id` values.
 *
 * @example
 * ```ts
 * import { createComponentMessage, createTextDisplay } from "discord0";
 *
 * app.command("status", "Show status", () =>
 *   createComponentMessage([createTextDisplay("## All systems operational")]),
 * );
 * ```
 *
 * @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference)
 */
export function createComponentMessage(
  components: readonly MessageComponent[],
  options: ComponentMessageOptions = {},
): ComponentMessageData {
  for (const key of [
    "content",
    "embeds",
    "poll",
    "stickers",
    "sticker_ids",
  ] as const) {
    if (options[key] !== undefined)
      throw new Discord0Error(
        "INVALID_COMPONENT",
        `Components v2 messages cannot include ${key}`,
        {
          fix: `Remove ${key}, and put the text in a TextDisplay component instead; or drop MessageFlags.IsComponentsV2 to send a classic message.`,
        },
      );
  }
  validateMessageComponents(components);
  return structuredClone({
    ...options,
    components: [...components],
    flags: (options.flags ?? 0) | MessageFlags.IsComponentsV2,
  });
}

/**
 * Creates a Components v2 text display that renders `content` (1 to 4000
 * characters) as Markdown.
 *
 * @example
 * ```ts
 * import { createComponentMessage, createTextDisplay } from "discord0";
 *
 * createComponentMessage([createTextDisplay("**Hello!**")]);
 * ```
 *
 * @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference)
 */
export function createTextDisplay(
  content: string,
  options: Options<TextDisplayComponent, "content"> = {},
): TextDisplayComponent {
  return copy({ ...options, type: ComponentType.TextDisplay, content });
}

/**
 * Creates a Discord button component. Interactive buttons default to
 * `ButtonStyle.Primary`. Pass `style: ButtonStyle.Link` for a link button or
 * `style: ButtonStyle.Premium` for a premium button.
 *
 * @example
 * ```ts
 * import { createActionRow, createButton } from "discord0";
 *
 * createActionRow([createButton({ custom_id: "confirm", label: "Confirm" })]);
 * ```
 *
 * @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference)
 */
export function createButton(options: ButtonOptions): ButtonComponent {
  return copy({
    ...options,
    type: ComponentType.Button,
    style: options.style ?? ButtonStyle.Primary,
  });
}

/**
 * Creates an Action Row holding 1 to 5 buttons or a single select menu.
 *
 * @example
 * ```ts
 * import { createActionRow, createButton } from "discord0";
 *
 * const row = createActionRow([
 *   createButton({ custom_id: "yes", label: "Yes" }),
 *   createButton({ custom_id: "no", label: "No" }),
 * ]);
 * ```
 *
 * @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference)
 */
export function createActionRow(
  components: readonly ButtonComponent[] | readonly [SelectComponent],
  options: Options<ActionRowComponent, "components"> = {},
): ActionRowComponent {
  return copy({
    ...options,
    type: ComponentType.ActionRow,
    components: [...components],
  });
}

/**
 * Creates a Components v2 Section that pairs 1 to 3 {@link createTextDisplay}
 * blocks with a button or thumbnail accessory.
 *
 * @example
 * ```ts
 * import { createButton, createSection, createTextDisplay } from "discord0";
 *
 * createSection(
 *   [createTextDisplay("Ticket #42")],
 *   createButton({ custom_id: "claim:42", label: "Claim" }),
 * );
 * ```
 *
 * @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference)
 */
export function createSection(
  components: readonly TextDisplayComponent[],
  accessory: SectionComponent["accessory"],
  options: Options<SectionComponent, "components" | "accessory"> = {},
): SectionComponent {
  return copy({
    ...options,
    type: ComponentType.Section,
    components: [...components],
    accessory,
  });
}

/**
 * Creates a Components v2 Container that groups 1 to 39 child components,
 * with an optional `accent_color` or `spoiler`. A container can't hold another
 * container or a bare button or select menu.
 *
 * @example
 * ```ts
 * import { createContainer, createTextDisplay } from "discord0";
 *
 * createContainer([createTextDisplay("Summary")], { accent_color: 0x5865f2 });
 * ```
 *
 * @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference)
 */
export function createContainer(
  components: readonly ContainerComponent["components"][number][],
  options: Options<ContainerComponent, "components"> = {},
): ContainerComponent {
  return copy({
    ...options,
    type: ComponentType.Container,
    components: [...components],
  });
}

/**
 * Creates a Components v2 Thumbnail accessory for {@link createSection}.
 *
 * @example
 * ```ts
 * import { createSection, createTextDisplay, createThumbnail } from "discord0";
 *
 * createSection(
 *   [createTextDisplay("Release v1.0")],
 *   createThumbnail("https://example.com/icon.png"),
 * );
 * ```
 *
 * @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference)
 */
export function createThumbnail(
  url: string,
  options: Options<ThumbnailComponent, "media"> = {},
): ThumbnailComponent {
  return copy({ ...options, type: ComponentType.Thumbnail, media: { url } });
}

/**
 * Creates a Components v2 Media Gallery from 1 to 10 image or video URLs, or
 * {@link MediaGalleryItem} objects with optional descriptions and spoilers.
 *
 * @example
 * ```ts
 * import { createMediaGallery } from "discord0";
 *
 * createMediaGallery(["https://example.com/preview.png"]);
 * ```
 *
 * @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference)
 */
export function createMediaGallery(
  items: readonly (string | MediaGalleryItem)[],
  options: Options<MediaGalleryComponent, "items"> = {},
): MediaGalleryComponent {
  return copy({
    ...options,
    type: ComponentType.MediaGallery,
    items: items.map((item) =>
      typeof item === "string" ? { media: { url: item } } : item,
    ),
  });
}

/**
 * Creates a Components v2 File block for a file uploaded with the message.
 * `url` must be `attachment://<filename>`.
 *
 * @example
 * ```ts
 * import { createFile } from "discord0";
 *
 * createFile("attachment://report.pdf");
 * ```
 *
 * @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference)
 */
export function createFile(
  url: string,
  options: Options<FileComponent, "file"> = {},
): FileComponent {
  return copy({ ...options, type: ComponentType.File, file: { url } });
}

/**
 * Creates a Components v2 Separator, which adds space and an optional
 * divider line between components.
 *
 * @example
 * ```ts
 * import { createSeparator, SeparatorSpacingSize } from "discord0";
 *
 * createSeparator({ divider: true, spacing: SeparatorSpacingSize.Small });
 * ```
 *
 * @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference)
 */
export function createSeparator(
  options: Options<SeparatorComponent> = {},
): SeparatorComponent {
  return copy({ ...options, type: ComponentType.Separator });
}

type SelectOptions<T> = Omit<T, "type" | "custom_id" | "required">;
type StringSelect = Schemas["StringSelectComponentForMessageRequest"];

/**
 * Creates a String Select menu with 1 to 25 options, for use inside
 * {@link createActionRow}.
 *
 * @example
 * ```ts
 * import { createActionRow, createStringSelect } from "discord0";
 *
 * createActionRow([
 *   createStringSelect("color", [
 *     { label: "Red", value: "red" },
 *     { label: "Blue", value: "blue" },
 *   ]),
 * ]);
 * ```
 *
 * @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference)
 */
export function createStringSelect(
  custom_id: string,
  options: readonly StringSelect["options"][number][],
  settings: Omit<SelectOptions<StringSelect>, "options"> = {},
): StringSelect {
  return copy({
    ...settings,
    type: ComponentType.StringSelect,
    custom_id,
    options: [...options],
  });
}

/**
 * Creates a User Select menu component for use inside {@link createActionRow}.
 *
 * @example
 * ```ts
 * import { createActionRow, createUserSelect } from "discord0";
 *
 * createActionRow([createUserSelect("assign-user", { placeholder: "Pick a user" })]);
 * ```
 *
 * @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference)
 */
export function createUserSelect(
  custom_id: string,
  options: SelectOptions<Schemas["UserSelectComponentForMessageRequest"]> = {},
): Schemas["UserSelectComponentForMessageRequest"] {
  return copy({ ...options, type: ComponentType.UserSelect, custom_id });
}

/**
 * Creates a Role Select menu component for use inside {@link createActionRow}.
 *
 * @example
 * ```ts
 * import { createActionRow, createRoleSelect } from "discord0";
 *
 * createActionRow([createRoleSelect("pick-role", { placeholder: "Pick a role" })]);
 * ```
 *
 * @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference)
 */
export function createRoleSelect(
  custom_id: string,
  options: SelectOptions<Schemas["RoleSelectComponentForMessageRequest"]> = {},
): Schemas["RoleSelectComponentForMessageRequest"] {
  return copy({ ...options, type: ComponentType.RoleSelect, custom_id });
}

/**
 * Creates a Mentionable (users and roles) Select menu component for use inside
 * {@link createActionRow}.
 *
 * @example
 * ```ts
 * import { createActionRow, createMentionableSelect } from "discord0";
 *
 * createActionRow([createMentionableSelect("notify", { placeholder: "Notify..." })]);
 * ```
 *
 * @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference)
 */
export function createMentionableSelect(
  custom_id: string,
  options: SelectOptions<
    Schemas["MentionableSelectComponentForMessageRequest"]
  > = {},
): Schemas["MentionableSelectComponentForMessageRequest"] {
  return copy({ ...options, type: ComponentType.MentionableSelect, custom_id });
}

/**
 * Creates a Channel Select menu component for use inside {@link createActionRow}.
 *
 * @example
 * ```ts
 * import { createActionRow, createChannelSelect } from "discord0";
 *
 * createActionRow([createChannelSelect("log-channel", { placeholder: "Select channel" })]);
 * ```
 *
 * @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference)
 */
export function createChannelSelect(
  custom_id: string,
  options: SelectOptions<
    Schemas["ChannelSelectComponentForMessageRequest"]
  > = {},
): Schemas["ChannelSelectComponentForMessageRequest"] {
  return copy({ ...options, type: ComponentType.ChannelSelect, custom_id });
}
