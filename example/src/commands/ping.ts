import { SlashCommand } from "@natebabyak/discord.ts";

export default new SlashCommand("ping", "Replies with Pong!").handle(
  async (ctx) => {
    await ctx.reply({ content: "Pong!" });
  },
);
