import { ApplicationCommandOptionType, Discord } from "discord0";

const numberOptions = [
  {
    type: ApplicationCommandOptionType.Number,
    name: "a",
    description: "First number",
    required: true,
  },
  {
    type: ApplicationCommandOptionType.Number,
    name: "b",
    description: "Second number",
    required: true,
  },
] as const;

export const math = new Discord()
  .command(
    {
      name: "add",
      description: "Add two numbers",
      options: numberOptions,
    },
    (c) => `${c.options.a} + ${c.options.b} = ${c.options.a + c.options.b}`,
  )
  .command(
    {
      name: "multiply",
      description: "Multiply two numbers",
      options: numberOptions,
    },
    (c) => `${c.options.a} × ${c.options.b} = ${c.options.a * c.options.b}`,
  );
