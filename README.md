# discord.ts

A TypeScript-first Discord application framework.

## Getting Started

### Creating a new project

```sh
bun x @natebabyak/discord.ts create my-app
```

```sh
cd my-app
```

```sh
bun install
```

Configure `.env.local`

```sh
bun start
```

The CLI creates `.env.local` for you (plus `.env.example`) and includes a minimal
ping command starter.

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

## Registering Commands

discord.ts automatically registers commands.

### Using `commands`

`src/commands/foo.ts`

```ts
import { SlashCommand } from "@natebabyak/discord.ts";

export default new SlashCommand("foo", "Replies with Bar!")
  .handle(async (ctx) => {
    await ctx.reply({ content: "Bar!" });
  });
```

`src/commands/bar.ts`

```ts
import { SlashCommand } from "@natebabyak/discord.ts";

export default new SlashCommand("bar", "Replies with Baz!")
  .handle(async (ctx) => {
    await ctx.reply({ content: "Baz!" });
  });
```

### Using `commands.ts`

`src/commands.ts`

```ts
import { Client, SlashCommand } from "@natebabyak/discord.ts";

const foo = new SlashCommand("foo", "Replies with Bar!")
  .handle(async (ctx) => {
    await ctx.reply({ content: "Bar!" });
  });

const bar = new SlashCommand("bar", "Replies with Baz!")
  .handle(async (ctx) => {
    await ctx.reply({ content: "Baz!" });
  });

export default { foo, bar };
```

### Using `index.ts`

`src/index.ts`

```ts
import { Client, SlashCommand } from "@natebabyak/discord.ts";

const foo = new SlashCommand("foo", "Replies with Bar!")
  .handle(async (ctx) => {
    await ctx.reply({ content: "Bar!" });
  });

const bar = new SlashCommand("bar", "Replies with Baz!")
  .handle(async (ctx) => {
    await ctx.reply({ content: "Baz!" });
  });

export default { foo, bar };

const client = new Client();

await client.login();
```

### Custom Command

```ts
import { Client } from "@natebabyak/discord.ts";

const client = new Client({
  commands: ["*"]
});

await client.login();
```

## License

[MIT](LICENSE.txt)

## Contributing

## Acknowledgments

- [discord.js](https://discord.js.org/)
- [discord-api-types](https://discord-api-types.dev/)
