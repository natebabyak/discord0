# discord.ts

A minimal Discord application API wrapper in pure TypeScript with a DX-first API.
It focuses on:

- Core client flow (`Client`, REST, interaction server)
- Application commands (typed slash command builder + typed handler options)
- Embeds (`EmbedBuilder`)

## Install

```bash
bun install
```

## Example

```ts
import {
  Client,
  SlashCommand,
  EmbedBuilder,
} from "./src/index";

const client = new Client({
  token: process.env.DISCORD_TOKEN!,
  applicationId: process.env.DISCORD_APPLICATION_ID!,
});

const hello = new SlashCommand("hello", "Say hello").addStringOption(
  "name",
  (option) => option.setDescription("Target name").setRequired(true),
);

client.command(hello, async (ctx) => {
  const embed = new EmbedBuilder()
    .setTitle("Hello")
    .setDescription(`Hi ${ctx.options.name}!`);

  await ctx.reply({ embeds: [embed.toJSON()] });
});

await client.syncGlobalCommands();
client.startServer({ publicKey: process.env.DISCORD_PUBLIC_KEY! });
```

`ctx.options` is fully inferred from your command definition.
