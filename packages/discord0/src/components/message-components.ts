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
export type MessageComponent = NonNullable<MessageData["components"]>[number];
export type ActionRowComponent = Schemas["ActionRowComponentForMessageRequest"];
export type ButtonComponent = Schemas["ButtonComponentForMessageRequest"];
export type SelectComponent = Exclude<
  ActionRowComponent["components"][number],
  ButtonComponent
>;
export type TextDisplayComponent =
  Schemas["TextDisplayComponentForMessageRequest"];
export type SectionComponent = Schemas["SectionComponentForMessageRequest"];
export type ContainerComponent = Schemas["ContainerComponentForMessageRequest"];
export type ThumbnailComponent = Schemas["ThumbnailComponentForMessageRequest"];
export type MediaGalleryComponent =
  Schemas["MediaGalleryComponentForMessageRequest"];
export type MediaGalleryItem = MediaGalleryComponent["items"][number];
export type FileComponent = Schemas["FileComponentForMessageRequest"];
export type SeparatorComponent = Schemas["SeparatorComponentForMessageRequest"];

type Options<T, Keys extends keyof T = never> = Omit<T, "type" | Keys>;
type ButtonAppearance = Pick<
  ButtonComponent,
  "id" | "disabled" | "label" | "emoji"
>;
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

/** Build a reusable, plain-data v2 message for replies, updates, follow-ups, or REST. */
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

export function createTextDisplay(
  content: string,
  options: Options<TextDisplayComponent, "content"> = {},
): TextDisplayComponent {
  return copy({ ...options, type: ComponentType.TextDisplay, content });
}

/** Interactive buttons default to the primary style; link and premium styles are explicit. */
export function createButton(options: ButtonOptions): ButtonComponent {
  return copy({
    ...options,
    type: ComponentType.Button,
    style: options.style ?? ButtonStyle.Primary,
  });
}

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

export function createThumbnail(
  url: string,
  options: Options<ThumbnailComponent, "media"> = {},
): ThumbnailComponent {
  return copy({ ...options, type: ComponentType.Thumbnail, media: { url } });
}

/** Strings are media URLs; objects can also specify descriptions and spoiler state. */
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

/** Reference an uploaded attachment using attachment://filename. */
export function createFile(
  url: string,
  options: Options<FileComponent, "file"> = {},
): FileComponent {
  return copy({ ...options, type: ComponentType.File, file: { url } });
}

export function createSeparator(
  options: Options<SeparatorComponent> = {},
): SeparatorComponent {
  return copy({ ...options, type: ComponentType.Separator });
}

type SelectOptions<T> = Omit<T, "type" | "custom_id" | "required">;
type StringSelect = Schemas["StringSelectComponentForMessageRequest"];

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

export function createUserSelect(
  custom_id: string,
  options: SelectOptions<Schemas["UserSelectComponentForMessageRequest"]> = {},
): Schemas["UserSelectComponentForMessageRequest"] {
  return copy({ ...options, type: ComponentType.UserSelect, custom_id });
}

export function createRoleSelect(
  custom_id: string,
  options: SelectOptions<Schemas["RoleSelectComponentForMessageRequest"]> = {},
): Schemas["RoleSelectComponentForMessageRequest"] {
  return copy({ ...options, type: ComponentType.RoleSelect, custom_id });
}

export function createMentionableSelect(
  custom_id: string,
  options: SelectOptions<
    Schemas["MentionableSelectComponentForMessageRequest"]
  > = {},
): Schemas["MentionableSelectComponentForMessageRequest"] {
  return copy({ ...options, type: ComponentType.MentionableSelect, custom_id });
}

export function createChannelSelect(
  custom_id: string,
  options: SelectOptions<
    Schemas["ChannelSelectComponentForMessageRequest"]
  > = {},
): Schemas["ChannelSelectComponentForMessageRequest"] {
  return copy({ ...options, type: ComponentType.ChannelSelect, custom_id });
}
