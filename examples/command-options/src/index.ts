import { ApplicationCommandOptionType, Discord } from "discord0";

const app = new Discord();

app.command(
  {
    name: "roll",
    description: "Roll a die",
    options: [
      {
        type: ApplicationCommandOptionType.Integer,
        name: "sides",
        description: "Number of sides (2 to 100)",
        required: true,
        min_value: 2,
        max_value: 100,
      },
      {
        type: ApplicationCommandOptionType.String,
        name: "label",
        description: "Optional label for the roll",
      },
      {
        type: ApplicationCommandOptionType.Boolean,
        name: "private",
        description: "Only show the result to you",
      },
    ],
  },
  async (c) => {
    const roll = 1 + Math.floor(Math.random() * c.options.sides);
    const prefix = c.options.label ? `${c.options.label}: ` : "";
    const message = `${prefix}rolled **${roll}** on a d${c.options.sides}.`;
    if (c.options.private) {
      await c.replyEphemeral(message);
      return;
    }
    return message;
  },
);

export default app;
