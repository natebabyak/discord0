import { SlashCommand } from "../../../src/index";

export default new SlashCommand("roll", "Rolls a random number.")
  .addIntegerOption("max", (option) =>
    option.setMinValue(1).setMaxValue(1_000_000),
  )
  .addIntegerOption("min", (option) => option.setMinValue(0))
  .handle(async (ctx) => {
    const max = ctx.options.max ?? 100;
    const min = ctx.options.min ?? 1;
    const value = Math.floor(Math.random() * (max - min + 1)) + min;

    await ctx.reply({
      content: `${ctx.user?.username ?? "Someone"} rolled a \`${value}\`!`,
    });
  });
