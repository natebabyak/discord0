import { createCommand } from "../../src";

const ping = createCommand({
  name: "loaded",
  description: "Loaded from disk",
}).handler(async ({ ctx }) => {
  await ctx.reply("loaded");
});
export default ping;
export { ping };
export const helper = "not a command";
