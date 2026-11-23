import {
  ButtonStyle,
  createActionRow,
  createButton,
  createCustomId,
  Discord,
  type MessageData,
} from "discord0";

export const counterButton = createCustomId("counter:{action}:{count}");

function counterMessage(count: number): MessageData {
  return {
    content: `Count: **${count}**`,
    components: [
      createActionRow([
        createButton({
          custom_id: counterButton.id({ action: "dec", count: String(count) }),
          label: "-1",
          style: ButtonStyle.Secondary,
        }),
        createButton({
          custom_id: counterButton.id({ action: "inc", count: String(count) }),
          label: "+1",
          style: ButtonStyle.Primary,
        }),
        createButton({
          custom_id: counterButton.id({
            action: "reset",
            count: String(count),
          }),
          label: "Reset",
          style: ButtonStyle.Danger,
          disabled: count === 0,
        }),
      ]),
    ],
  };
}

const app = new Discord();

app.command("counter", "Start an interactive counter", () => counterMessage(0));

app.component(counterButton, (c) => {
  const current = Number(c.params.count) || 0;
  const next =
    c.params.action === "inc"
      ? current + 1
      : c.params.action === "dec"
        ? current - 1
        : 0;
  return c.update(counterMessage(next));
});

export default app;
