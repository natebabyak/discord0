import { SlashCommand } from "../../../src/index";

export default new SlashCommand("ping", "Replies with Pong!").handle(
  async (ctx) => {
    await ctx.reply({ content: "Pong!" });
  },
);
