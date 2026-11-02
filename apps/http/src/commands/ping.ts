import { createCommand } from "discord0";

export default createCommand({
  name: "ping",
  description: "Replies with Pong!",
}).handler(async ({ ctx }) => {
  await ctx.reply("Pong!");
});
