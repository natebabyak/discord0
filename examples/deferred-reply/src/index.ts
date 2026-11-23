import { ApplicationCommandOptionType, Discord, MessageFlags } from "discord0";

async function buildSummary(text: string): Promise<string> {
  const words = text.trim().split(/\s+/).filter(Boolean);
  return `Processed ${words.length} word(s).`;
}

const app = new Discord();

app.command(
  {
    name: "summarize",
    description: "Run async work and update a deferred reply",
    options: [
      {
        type: ApplicationCommandOptionType.String,
        name: "text",
        description: "Text to summarize",
        required: true,
      },
    ],
  },
  async (c) => {
    await c.defer();
    const summary = await buildSummary(c.options.text);
    await c.editReply(summary);
    await c.followUp({
      content: "Done! Only you can see this confirmation.",
      flags: MessageFlags.Ephemeral,
    });
  },
);

export default app;
