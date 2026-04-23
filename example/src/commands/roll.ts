import { SlashCommand } from "@natebabyak/discord.ts";

export default new SlashCommand("roll", "Rolls a random number.")
  .addIntegerOption("max", (option) =>
    option
      .setDescription("Maximum possible roll value")
      .setMinValue(1)
      .setMaxValue(1_000_000),
  )
  .addIntegerOption("min", (option) =>
    option.setDescription("Minimum possible roll value").setMinValue(0),
  )
  .handle(async (ctx) => {
    const max = ctx.options.max ?? 100;
    const min = ctx.options.min ?? 1;
    const value = Math.floor(Math.random() * (max - min + 1)) + min;

    await ctx.reply({
      content: `${ctx.user} rolled a \`${value}\`!`,
    });
  });
