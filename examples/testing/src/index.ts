import {
  ApplicationCommandOptionType,
  ButtonStyle,
  createActionRow,
  createButton,
  Discord,
} from "discord0";

const app = new Discord();

app.command(
  {
    name: "greet",
    description: "Greet someone",
    options: [
      {
        type: ApplicationCommandOptionType.String,
        name: "name",
        description: "Who to greet",
        required: true,
      },
    ],
  },
  (c) => ({
    content: `Hello, ${c.options.name}!`,
    components: [
      createActionRow([
        createButton({
          custom_id: `wave:${c.options.name}`,
          label: "Wave back",
          style: ButtonStyle.Primary,
        }),
      ]),
    ],
  }),
);

app.component("wave:{name}", (c) =>
  c.update(`Waved back at ${c.params.name}!`),
);

app.command("slow", "Deferred reply", async (c) => {
  await c.defer();
  await c.editReply("Finished!");
});

export default app;
