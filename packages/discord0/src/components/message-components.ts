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

/** Top-level message component union accepted in `components` arrays. @see [Discord0 documentation](https://discord0.babyak.dev/) */
export type MessageComponent = NonNullable<MessageData["components"]>[number];
/** Discord Action Row component returned by {@link createActionRow}. @see [Discord0 documentation](https://discord0.babyak.dev/) */
export type ActionRowComponent = Schemas["ActionRowComponentForMessageRequest"];
/** Discord Button component returned by {@link createButton}. @see [Discord0 documentation](https://discord0.babyak.dev/) */
export type ButtonComponent = Schemas["ButtonComponentForMessageRequest"];
/** Union of all Discord select menu components. @see [Discord0 documentation](https://discord0.babyak.dev/) */
export type SelectComponent = Exclude<
  ActionRowComponent["components"][number],
  ButtonComponent
>;
/** Discord Components v2 Text Display returned by {@link createTextDisplay}. @see [Discord0 documentation](https://discord0.babyak.dev/) */
export type TextDisplayComponent =
  Schemas["TextDisplayComponentForMessageRequest"];
/** Discord Components v2 Section returned by {@link createSection}. @see [Discord0 documentation](https://discord0.babyak.dev/) */
export type SectionComponent = Schemas["SectionComponentForMessageRequest"];
/** Discord Components v2 Container returned by {@link createContainer}. @see [Discord0 documentation](https://discord0.babyak.dev/) */
export type ContainerComponent = Schemas["ContainerComponentForMessageRequest"];
/** Discord Components v2 Thumbnail returned by {@link createThumbnail}. @see [Discord0 documentation](https://discord0.babyak.dev/) */
export type ThumbnailComponent = Schemas["ThumbnailComponentForMessageRequest"];
/** Discord Components v2 Media Gallery returned by {@link createMediaGallery}. @see [Discord0 documentation](https://discord0.babyak.dev/) */
export type MediaGalleryComponent =
  Schemas["MediaGalleryComponentForMessageRequest"];
/** Single item inside a {@link MediaGalleryComponent}. @see [Discord0 documentation](https://discord0.babyak.dev/) */
export type MediaGalleryItem = MediaGalleryComponent["items"][number];
/** Discord Components v2 File component returned by {@link createFile}. @see [Discord0 documentation](https://discord0.babyak.dev/) */
export type FileComponent = Schemas["FileComponentForMessageRequest"];
/** Discord Components v2 Separator returned by {@link createSeparator}. @see [Discord0 documentation](https://discord0.babyak.dev/) */
export type SeparatorComponent = Schemas["SeparatorComponentForMessageRequest"];

type Options<T, Keys extends keyof T = never> = Omit<T, "type" | Keys>;
type ButtonAppearance = Pick<
  ButtonComponent,
  "id" | "disabled" | "label" | "emoji"
>;

/**
 * Options accepted by {@link createButton}: interactive (`custom_id`),
 * link (`style: ButtonStyle.Link`, `url`), or premium (`style: ButtonStyle.Premium`, `sku_id`).
 *
 * @see [Discord0 documentation](https://discord0.babyak.dev/)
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
 * Extra message options accepted by {@link createComponentMessage} (excludes
 * classic fields incompatible with Components v2 such as `content` and `embeds`).
 *
 * @see [Discord0 documentation](https://discord0.babyak.dev/)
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
 * @see [Discord0 documentation](https://discord0.babyak.dev/)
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
 * Builds a validated Components v2 message (with `MessageFlags.IsComponentsV2`
 * set) for replies, updates, follow-ups, or `c.send()`.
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
 * @see [Discord0 documentation](https://discord0.babyak.dev/)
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
 * Creates a Components v2 Markdown text display block.
 *
 * @example
 * ```ts
 * import { createComponentMessage, createTextDisplay } from "discord0";
 *
 * createComponentMessage([createTextDisplay("**Hello!**")]);
 * ```
 *
 * @see [Discord0 documentation](https://discord0.babyak.dev/)
 */
export function createTextDisplay(
  content: string,
  options: Options<TextDisplayComponent, "content"> = {},
): TextDisplayComponent {
  return copy({ ...options, type: ComponentType.TextDisplay, content });
}

/**
 * Creates a Discord button component. Interactive buttons default to
 * `ButtonStyle.Primary`; pass `style: ButtonStyle.Link` or `ButtonStyle.Premium`
 * explicitly for link or SKU buttons.
 *
 * @example
 * ```ts
 * import { createActionRow, createButton } from "discord0";
 *
 * createActionRow([createButton({ custom_id: "confirm", label: "Confirm" })]);
 * ```
 *
 * @see [Discord0 documentation](https://discord0.babyak.dev/)
 */
export function createButton(options: ButtonOptions): ButtonComponent {
  return copy({
    ...options,
    type: ComponentType.Button,
    style: options.style ?? ButtonStyle.Primary,
  });
}

/**
 * Creates an Action Row holding up to 5 buttons or a single select menu.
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
 * @see [Discord0 documentation](https://discord0.babyak.dev/)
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
 * Creates a Components v2 Section pairing 1–3 {@link createTextDisplay} blocks
 * with a button or thumbnail accessory.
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
 * @see [Discord0 documentation](https://discord0.babyak.dev/)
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
 * Creates a Components v2 Container card grouping child components, with an
 * optional `accent_color` or `spoiler`.
 *
 * @example
 * ```ts
 * import { createContainer, createTextDisplay } from "discord0";
 *
 * createContainer([createTextDisplay("Summary")], { accent_color: 0x5865f2 });
 * ```
 *
 * @see [Discord0 documentation](https://discord0.babyak.dev/)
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
 * @see [Discord0 documentation](https://discord0.babyak.dev/)
 */
export function createThumbnail(
  url: string,
  options: Options<ThumbnailComponent, "media"> = {},
): ThumbnailComponent {
  return copy({ ...options, type: ComponentType.Thumbnail, media: { url } });
}

/**
 * Creates a Components v2 Media Gallery from image/video URLs or
 * {@link MediaGalleryItem} objects (with optional descriptions and spoilers).
 *
 * @example
 * ```ts
 * import { createMediaGallery } from "discord0";
 *
 * createMediaGallery(["https://example.com/preview.png"]);
 * ```
 *
 * @see [Discord0 documentation](https://discord0.babyak.dev/)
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
 * Creates a Components v2 File block referencing an uploaded attachment via
 * `attachment://<filename>`.
 *
 * @example
 * ```ts
 * import { createFile } from "discord0";
 *
 * createFile("attachment://report.pdf");
 * ```
 *
 * @see [Discord0 documentation](https://discord0.babyak.dev/)
 */
export function createFile(
  url: string,
  options: Options<FileComponent, "file"> = {},
): FileComponent {
  return copy({ ...options, type: ComponentType.File, file: { url } });
}

/**
 * Creates a Components v2 visual divider/spacer between components.
 *
 * @example
 * ```ts
 * import { createSeparator, SeparatorSpacingSize } from "discord0";
 *
 * createSeparator({ divider: true, spacing: SeparatorSpacingSize.Small });
 * ```
 *
 * @see [Discord0 documentation](https://discord0.babyak.dev/)
 */
export function createSeparator(
  options: Options<SeparatorComponent> = {},
): SeparatorComponent {
  return copy({ ...options, type: ComponentType.Separator });
}

type SelectOptions<T> = Omit<T, "type" | "custom_id" | "required">;
type StringSelect = Schemas["StringSelectComponentForMessageRequest"];

/**
 * Creates a String Select menu component for use inside {@link createActionRow}.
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
 * @see [Discord0 documentation](https://discord0.babyak.dev/)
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
 * @see [Discord0 documentation](https://discord0.babyak.dev/)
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
 * @see [Discord0 documentation](https://discord0.babyak.dev/)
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
 * @see [Discord0 documentation](https://discord0.babyak.dev/)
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
 * @see [Discord0 documentation](https://discord0.babyak.dev/)
 */
export function createChannelSelect(
  custom_id: string,
  options: SelectOptions<
    Schemas["ChannelSelectComponentForMessageRequest"]
  > = {},
): Schemas["ChannelSelectComponentForMessageRequest"] {
  return copy({ ...options, type: ComponentType.ChannelSelect, custom_id });
}
