import { createCommand } from "discord0/commands";

export const command = createCommand({ name: "ping", description: "Ping" }).handler(
  async ({ ctx }) => {
    await ctx.reply("Pong!");
  },
);
