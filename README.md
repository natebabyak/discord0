# discord.ts

A strongly typed Discord application API wrapper for TypeScript with DX-first IntelliSense.

## Install

```bash
bun install
```

## Typed Commands Without Decorators

```ts
import { Client, SlashCommand } from "./src/index";

const ping = new SlashCommand("ping", "Replies with Pong!").handle(
  async (ctx) => {
    await ctx.reply({ content: "Pong!" });
  },
);

const client = new Client({
  token: process.env.DISCORD_TOKEN!,
  applicationId: process.env.DISCORD_APPLICATION_ID!,
});

client.registerMany([ping]);
await client.syncCommands({ mode: "diff" });
```

## Automatic Command Loading

- Single file: `await client.loadCommandsFromFile("./src/commands.ts")`
- Folder scan: `await client.loadCommandsFromDirectory("./src/commands")`
- Custom set: `client.registerMany(customCommandSet)`
