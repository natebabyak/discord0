# discord0

[![CI](https://github.com/natebabyak/discord0/actions/workflows/ci.yml/badge.svg)](https://github.com/natebabyak/discord0/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/discord0)](https://www.npmjs.com/package/discord0)

The Discord application framework that scales to zero.

> [!WARNING]
> discord0 is in alpha. APIs can change between releases without notice.

Docs: [discord0.babyak.dev](https://discord0.babyak.dev)

## Quick start

You need [Node.js](https://nodejs.org) 22+ or [Bun](https://bun.sh), and a
[Discord application](https://discord.com/developers/applications).

Create a project:

```sh
npx discord0 init my-bot
```

Install dependencies:

```sh
cd my-bot && npm install
```

Copy `.env.example` to `.env`, then add your credentials and test server ID:

```sh
cp .env.example .env
```

Run locally and sync commands to your test server:

```sh
npx discord0 dev --tunnel
```

Deploy and sync commands globally:

```sh
npx discord0 deploy
```

## Example

```ts
import { Discord } from "discord0";

const app = new Discord();

app.command("ping", "Replies with Pong!", () => "Pong!");

export default app;
```

[`examples/ping`](examples/ping)

## Features

### Command options

`c.options` is typed from the command definition.

```ts
app.command(
  {
    name: "roll",
    description: "Roll a die",
    options: [
      {
        type: ApplicationCommandOptionType.Integer,
        name: "sides",
        description: "Number of sides",
        required: true,
      },
    ],
  },
  (c) => `Rolled ${1 + Math.floor(Math.random() * c.options.sides)}`,
);
```

[`examples/command-options`](examples/command-options)

### Autocomplete

Return choices as the user types.

```ts
app.autocomplete("docs", (c) =>
  TOPICS.filter((t) => t.name.includes(String(c.focused?.value ?? ""))).map(
    (t) => ({ name: t.name, value: t.slug }),
  ),
);
```

[`examples/autocomplete`](examples/autocomplete)

### Components

Route buttons and select menus with typed custom ID templates.

```ts
const counter = createCustomId("counter:{action}:{count}");

app.component(counter, (c) => {
  const next = Number(c.params.count) + (c.params.action === "inc" ? 1 : -1);
  return c.update(`Count: ${next}`);
});
```

[`examples/buttons`](examples/buttons)

### Modals

Open a modal and read the submitted fields with `c.text()`.

```ts
app.command("feedback", "Send feedback", (c) =>
  c.showModal(createModal({ custom_id: "feedback", title: "Feedback", components: [...] })),
);

app.modal("feedback", (c) => c.replyEphemeral(`Received: ${c.text("subject")}`));
```

[`examples/modals`](examples/modals)

### Context menus

Handle user and message commands from the right-click menu.

```ts
app.user("User Info", (c) => c.replyEphemeral(c.interaction.data.target_id));
app.message("Word Count", (c) => c.replyEphemeral("Counted!"));
```

[`examples/context-menus`](examples/context-menus)

### Deferred replies

Defer slow work, then edit the reply. Handlers that don't respond in time are
deferred for you.

```ts
app.command("summarize", "Run async work", async (c) => {
  await c.defer();
  await c.editReply(await summarize());
});
```

[`examples/deferred-reply`](examples/deferred-reply)

### Sub-apps

Mount a sub-app as a command group.

```ts
const math = new Discord().command("add", "Add numbers", () => "42");
app.route("math", "Basic arithmetic", math); // /math add
```

[`examples/sub-apps`](examples/sub-apps)

### Scheduled tasks

`discord0 deploy` registers each cron schedule with your host's scheduler.
The Node.js and Bun adapters run tasks in process.

```ts
app.task("standup", "0 13 * * 1-5", (c) => c.send(channelId, "Standup!"));
```

[`examples/tasks`](examples/tasks)

### Webhooks

Verify and handle webhooks from other services.

```ts
app.webhook("/webhooks/github", { verify: verifyHmac({ ... }) }, (c) => {
  c.waitUntil(c.send(channelId, "New push!"));
  return new Response(null, { status: 202 });
});
```

[`examples/webhooks`](examples/webhooks)

### Discord events

Receive Discord webhook events over HTTP.

```ts
app.event("APPLICATION_AUTHORIZED", (c) => {
  console.log(`${c.data.user.username} installed the app`);
});
```

[`examples/events`](examples/events)

### Entitlements

Gate premium commands with `c.requireEntitlement()`.

```ts
app.command("pro", "Premium feature", async (c) => {
  if (!(await c.requireEntitlement(skuId))) return;
  return "Welcome to pro.";
});
```

### Testing

Run interactions against your app offline, with any test runner.

```ts
const client = createTestClient(app);
const result = await client.command("greet", { name: "Ada" });
expect(result.reply?.content).toBe("Hello, Ada!");
```

[`examples/testing`](examples/testing)

### Shared rate limits

Pass a shared `RateLimitStore` so serverless instances share Discord's rate
limits.

```ts
const app = new Discord({
  rateLimitStore: upstashRateLimitStore({ url, token }),
});
```

[`examples/rate-limit-store`](examples/rate-limit-store)

## Hosts

Choose a host with `discord0 init --adapter <name>`. To switch later, change
the adapter in `discord0.config.ts`.

| Host               | Adapter                                                       |
| ------------------ | ------------------------------------------------------------- |
| Cloudflare Workers | [`@discord0/adapter-cloudflare`](packages/adapter-cloudflare) |
| Vercel Functions   | [`@discord0/adapter-vercel`](packages/adapter-vercel)         |
| Netlify Functions  | [`@discord0/adapter-netlify`](packages/adapter-netlify)       |
| AWS Lambda         | [`@discord0/adapter-aws`](packages/adapter-aws)               |
| Node.js            | [`@discord0/adapter-node`](packages/adapter-node)             |
| Bun                | [`@discord0/adapter-bun`](packages/adapter-bun)               |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and
[ACKNOWLEDGEMENTS.md](ACKNOWLEDGEMENTS.md).

## License

https://github.com/natebabyak/discord0/blob/main/LICENSE
