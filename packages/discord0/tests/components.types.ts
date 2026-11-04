import {
  ButtonStyle,
  createActionRow,
  createButton,
  createComponentMessage,
  createContainer,
  createSection,
  createTextDisplay,
  createThumbnail,
  createUserSelect,
  type EditMessageData,
  type MessageData,
} from "discord0";
import type { ComponentMessageData } from "discord0/components";

export function componentTypeContracts() {
  const button = createButton({ custom_id: "ok", label: "OK" });
  const text = createTextDisplay("Hello");
  const thumbnail = createThumbnail("https://example.com/icon.png");
  const select = createUserSelect("users");
  const row = createActionRow([button]);
  const container = createContainer([text, row]);
  const payload: ComponentMessageData = createComponentMessage([container]);
  const reply: MessageData = payload;
  const edit: EditMessageData = payload;
  createSection([text], thumbnail);
  createActionRow([select]);
  createComponentMessage([text, row] as const);
  // @ts-expect-error A v2 message cannot contain legacy text.
  createComponentMessage([text], { content: "legacy" });
  // @ts-expect-error A v2 message cannot contain embeds.
  createComponentMessage([text], { embeds: [] });
  // @ts-expect-error Buttons cannot be top-level components.
  createComponentMessage([button]);
  // @ts-expect-error Containers cannot be nested.
  createContainer([container]);
  // @ts-expect-error Sections contain text displays.
  createSection([row], button);
  // @ts-expect-error Sections need a button or thumbnail accessory.
  createSection([text], select);
  // @ts-expect-error Rows cannot mix buttons and selects.
  createActionRow([button, select]);
  // @ts-expect-error Rows accept only one select.
  createActionRow([select, select]);
  // @ts-expect-error Interactive buttons require a custom ID.
  createButton({ label: "Missing ID" });
  // @ts-expect-error Link buttons require a URL.
  createButton({ style: ButtonStyle.Link, label: "Missing URL" });
  // @ts-expect-error Link buttons cannot include a custom ID.
  createButton({
    style: ButtonStyle.Link,
    label: "Link",
    url: "https://example.com",
    custom_id: "wrong",
  });
  // @ts-expect-error Premium buttons cannot include labels.
  createButton({ style: ButtonStyle.Premium, sku_id: "123", label: "Wrong" });
  // @ts-expect-error Message selects do not use the modal-only required option.
  createUserSelect("users", { required: true });
  void [reply, edit];
}
