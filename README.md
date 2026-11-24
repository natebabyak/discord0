# discord0

[![CI](https://github.com/natebabyak/discord0/actions/workflows/ci.yml/badge.svg)](https://github.com/natebabyak/discord0/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

The Discord application framework that scales to zero.

Read the docs at [discord0.babyak.dev](https://discord0.babyak.dev).

## Features

- **HTTP interactions**: slash commands, components, modals, autocomplete, and
  context menus — no Gateway connection required
- **Sub-apps**: organize features into modules and mount them with `app.route()`
- **Automatic deferrals**: long-running handlers defer and finish via `waitUntil`
- **Scheduled tasks**: `app.task()` compiles cron schedules to your host's
  native scheduler
- **Webhooks & events**: handle external webhooks (`app.webhook()`) and Discord
  events (`app.event()`)
- **Localization & monetization**: typed locale maps, `c.locale`, and
  `c.requireEntitlement()`
- **Offline testing**: `discord0/testing` simulates Discord interactions with
  any test runner
- **Multi-host CLI**: `init`, `dev --tunnel`, `deploy`, `sync`, `task`, and
  `test`

## Quick start

Requires [Node.js](https://nodejs.org) 22+ (or [Bun](https://bun.sh)) and a
[Discord application](https://discord.com/developers/applications).

```sh
npx discord0 init my-bot    # --adapter cloudflare | vercel | netlify | aws | node | bun
cd my-bot && npm install
cp .env.example .env        # add your credentials and test server ID
npx discord0 dev --tunnel   # run locally and sync commands to your test server
npx discord0 deploy         # bundle, deploy, and sync commands globally
```

```ts
import { Discord } from "discord0";

const app = new Discord();

app.command("ping", "Replies with Pong!", () => "Pong!");
app.component("approve:{id}", (c) => c.update(`Approved ${c.params.id}`));

export default app;
```

See [`examples/ping`](examples/ping).

## Usage

### Command options

Typed `c.options` inferred from your command definition.
([Example](examples/command-options))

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

### Autocomplete

Return dynamic choices as the user types. ([Example](examples/autocomplete))

```ts
app.autocomplete("docs", (c) =>
  TOPICS.filter((t) => t.name.includes(String(c.focused?.value ?? ""))).map(
    (t) => ({ name: t.name, value: t.slug }),
  ),
);
```

### Components

Route buttons and select menus with typed `CustomId` templates.
([Example](examples/buttons))

```ts
const counter = createCustomId("counter:{action}:{count}");

app.component(counter, (c) => {
  const next = Number(c.params.count) + (c.params.action === "inc" ? 1 : -1);
  return c.update(`Count: ${next}`);
});
```

### Modals

Open a modal and read submitted fields with `c.text()`.
([Example](examples/modals))

```ts
app.command("feedback", "Send feedback", (c) =>
  c.showModal(createModal({ custom_id: "feedback", title: "Feedback", components: [...] })),
);

app.modal("feedback", (c) => c.replyEphemeral(`Received: ${c.text("subject")}`));
```

### Context menus

Handle right-click user and message commands.
([Example](examples/context-menus))

```ts
app.user("User Info", (c) => c.replyEphemeral(c.interaction.data.target_id));
app.message("Word Count", (c) => c.replyEphemeral("Counted!"));
```

### Deferred replies

Defer slow work and edit or follow up when done.
([Example](examples/deferred-reply))

```ts
app.command("summarize", "Run async work", async (c) => {
  await c.defer();
  await c.editReply(await summarize());
});
```

### Sub-apps

Group related commands into sub-apps and mount them as subcommand groups.
([Example](examples/sub-apps))

```ts
const math = new Discord().command("add", "Add numbers", () => "42");
app.route("math", "Basic arithmetic", math); // /math add
```

### Scheduled tasks

Define cron jobs that deploy to your host's native scheduler.
([Example](examples/tasks))

```ts
app.task("standup", "0 13 * * 1-5", (c) => c.send(channelId, "Standup!"));
```

### Webhooks

Verify and handle incoming webhooks from external services.
([Example](examples/webhooks))

```ts
app.webhook("/webhooks/github", { verify: verifyHmac({ ... }) }, (c) => {
  c.waitUntil(c.send(channelId, "New push!"));
  return new Response(null, { status: 202 });
});
```

### Discord events

Receive Discord webhook events over HTTP. ([Example](examples/events))

```ts
app.event("APPLICATION_AUTHORIZED", (c) => {
  console.log(`${c.data.user.username} installed the app`);
});
```

### Localization & entitlements

Localize replies with `c.locale` and gate premium commands with
`c.requireEntitlement()`. ([Example](examples/localization-and-entitlements))

```ts
app.command("pro", "Premium feature", async (c) => {
  if (!(await c.requireEntitlement(skuId))) return;
  return "Welcome to pro.";
});
```

### Testing

Test commands, components, and deferred replies offline.
([Example](examples/testing))

```ts
const client = createTestClient(app);
const result = await client.command("greet", { name: "Ada" });
expect(result.reply?.content).toBe("Hello, Ada!");
```

### Shared rate limits

Share Discord's global rate limit across serverless isolates.
([Example](examples/rate-limit-store))

```ts
const app = new Discord({ rateLimitStore: new MemoryRateLimitStore() }); // or Redis / Durable Object
```

For a full app combining sub-apps, Components v2, modals, autocomplete, and
context menus, see [`examples/tickets`](examples/tickets).

## Deployment

Pick a host with `--adapter` during `init` (or switch anytime in
`discord0.config.ts`) and run `npx discord0 deploy`:

| Host               | Adapter                                                       |
| ------------------ | ------------------------------------------------------------- |
| Cloudflare Workers | [`@discord0/adapter-cloudflare`](packages/adapter-cloudflare) |
| Vercel Functions   | [`@discord0/adapter-vercel`](packages/adapter-vercel)         |
| Netlify Functions  | [`@discord0/adapter-netlify`](packages/adapter-netlify)       |
| AWS Lambda         | [`@discord0/adapter-aws`](packages/adapter-aws)               |
| Node.js            | [`@discord0/adapter-node`](packages/adapter-node)             |
| Bun                | [`@discord0/adapter-bun`](packages/adapter-bun)               |

## Contributing

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).

## Acknowledgements

See [ACKNOWLEDGEMENTS.md](ACKNOWLEDGEMENTS.md).

## License

[MIT](LICENSE) © 2026 Nate Babyak.
