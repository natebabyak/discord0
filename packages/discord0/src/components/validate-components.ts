import { ButtonStyle, ComponentType } from "discord-api-types/v10";

import { Discord0Error } from "../errors";
import type {
  ButtonComponent,
  MessageComponent,
  SelectComponent,
  ThumbnailComponent,
} from "./message-components";

type Component =
  | MessageComponent
  | ButtonComponent
  | SelectComponent
  | ThumbnailComponent;
const topLevelTypes = [1, 9, 10, 12, 13, 14, 17];
const selectTypes = [3, 5, 6, 7, 8];

function check(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Discord0Error("INVALID_COMPONENT", message);
}

function integer(value: number, min: number, max: number, name: string): void {
  check(
    Number.isInteger(value) && value >= min && value <= max,
    `${name} must be an integer from ${min} to ${max}`,
  );
}

function length(value: string, min: number, max: number, name: string): void {
  check(
    typeof value === "string" && value.length >= min && value.length <= max,
    `${name} must contain ${min}–${max} characters`,
  );
}

function media(item: {
  media: { url: string };
  description?: string | null;
}): void {
  check(
    /^(https?:\/\/|attachment:\/\/).+/.test(item.media.url),
    "Media requires an HTTP(S) URL or attachment:// reference",
  );
  if (item.description != null)
    length(item.description, 0, 1024, "Media description");
}

function children(component: Component): Component[] {
  if (component.type === ComponentType.Section)
    return [...component.components, component.accessory];
  return "components" in component ? component.components : [];
}

/** Validate each subtree too, so raw payloads can be composed with factory results. */
export function validateComponent(component: Component): void {
  if (component.id != null)
    integer(component.id, 0, 0xffffffff, "Component id");
  switch (component.type) {
    case ComponentType.ActionRow: {
      const items = component.components;
      check(
        (items.length >= 1 &&
          items.length <= 5 &&
          items.every((item) => item.type === ComponentType.Button)) ||
          (items.length === 1 && selectTypes.includes(items[0]!.type)),
        "Action rows require 1–5 buttons or exactly one select",
      );
      break;
    }
    case ComponentType.Button:
      integer(component.style, 1, 6, "Button style");
      if (component.style === ButtonStyle.Link) {
        length(component.url!, 1, 512, "Button URL");
        check(
          component.custom_id == null && component.sku_id == null,
          "Link buttons cannot include custom_id or sku_id",
        );
      } else if (component.style === ButtonStyle.Premium) {
        check(
          typeof component.sku_id === "string" &&
            /^\d+$/.test(component.sku_id),
          "Premium buttons require a sku_id",
        );
        check(
          component.custom_id == null &&
            component.url == null &&
            component.label == null &&
            component.emoji == null,
          "Premium buttons cannot include custom_id, url, label, or emoji",
        );
      } else {
        length(component.custom_id!, 1, 100, "Button custom_id");
        check(
          component.url == null && component.sku_id == null,
          "Interactive buttons cannot include url or sku_id",
        );
      }
      if (component.style !== ButtonStyle.Premium) {
        check(
          Boolean(component.label || component.emoji),
          "Buttons require a label or emoji",
        );
        if (component.label != null)
          length(component.label, 1, 80, "Button label");
      }
      break;
    case ComponentType.StringSelect:
    case ComponentType.UserSelect:
    case ComponentType.RoleSelect:
    case ComponentType.MentionableSelect:
    case ComponentType.ChannelSelect: {
      length(component.custom_id, 1, 100, "Select custom_id");
      const min = component.min_values ?? 1;
      const max = component.max_values ?? 1;
      integer(min, 0, 25, "Select min_values");
      integer(max, 1, 25, "Select max_values");
      check(min <= max, "Select min_values cannot exceed max_values");
      if (component.placeholder != null)
        length(component.placeholder, 0, 150, "Select placeholder");
      if (component.type === ComponentType.StringSelect) {
        integer(component.options.length, 1, 25, "Select option count");
        check(
          max <= component.options.length,
          "Select max_values cannot exceed the option count",
        );
        const values = new Set<string>();
        for (const option of component.options) {
          length(option.label, 1, 100, "Option label");
          length(option.value, 1, 100, "Option value");
          if (option.description != null)
            length(option.description, 0, 100, "Option description");
          check(
            !values.has(option.value),
            "Select option values must be unique",
          );
          values.add(option.value);
        }
      } else if (component.default_values?.length) {
        integer(
          component.default_values.length,
          min,
          max,
          "Select default value count",
        );
      }
      break;
    }
    case ComponentType.Section:
      integer(component.components.length, 1, 3, "Section text count");
      check(
        component.components.every(
          (item) => item.type === ComponentType.TextDisplay,
        ),
        "Sections can only contain text displays",
      );
      check(
        component.accessory.type === ComponentType.Button ||
          component.accessory.type === ComponentType.Thumbnail,
        "Section accessories must be buttons or thumbnails",
      );
      break;
    case ComponentType.TextDisplay:
      length(component.content, 1, 4000, "Text display content");
      break;
    case ComponentType.Thumbnail:
      media(component);
      break;
    case ComponentType.MediaGallery:
      integer(component.items.length, 1, 10, "Media gallery item count");
      component.items.forEach(media);
      break;
    case ComponentType.File:
      check(
        /^attachment:\/\/.+/.test(component.file.url),
        "Files require an attachment://filename reference",
      );
      break;
    case ComponentType.Separator:
      if (component.spacing != null)
        integer(component.spacing, 1, 2, "Separator spacing");
      break;
    case ComponentType.Container:
      integer(component.components.length, 1, 39, "Container child count");
      check(
        component.components.every((item) =>
          [1, 9, 10, 12, 13, 14].includes(item.type),
        ),
        "Containers cannot contain containers or standalone interactive components",
      );
      if (component.accent_color != null)
        integer(component.accent_color, 0, 0xffffff, "Container accent_color");
      break;
    default:
      throw new Discord0Error(
        "INVALID_COMPONENT",
        `Unsupported message component type ${JSON.stringify((component as { type?: unknown }).type)}`,
      );
  }
  children(component).forEach(validateComponent);
}

export function validateMessageComponents(
  components: readonly MessageComponent[],
): void {
  integer(components.length, 1, 40, "Message component count");
  const ids = new Set<number>();
  const customIds = new Set<string>();
  let count = 0;
  let textLength = 0;
  function visit(component: Component): void {
    check(
      ++count <= 40,
      "Messages can contain at most 40 components, including nested components",
    );
    if (component.type === ComponentType.TextDisplay) {
      textLength += component.content.length;
      check(
        textLength <= 4000,
        "Text displays can contain at most 4000 characters across a message",
      );
    }
    // Discord replaces zero IDs and assigns omitted IDs itself.
    if (component.id) {
      check(
        !ids.has(component.id),
        "Component ids must be unique within a message",
      );
      ids.add(component.id);
    }
    if ("custom_id" in component && component.custom_id != null) {
      check(
        !customIds.has(component.custom_id),
        "Component custom_ids must be unique within a message",
      );
      customIds.add(component.custom_id);
    }
    children(component).forEach(visit);
  }
  for (const component of components) {
    check(
      topLevelTypes.includes(component.type),
      "Invalid top-level message component",
    );
    validateComponent(component);
    visit(component);
  }
}
