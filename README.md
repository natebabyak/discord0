# discord0

[![CI](https://github.com/natebabyak/discord0/actions/workflows/ci.yml/badge.svg)](https://github.com/natebabyak/discord0/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A minimal, [Hono](https://hono.dev)-style router for Discord HTTP interactions,
built for serverless hosts. No Gateway, no long-lived connection.

```ts
import { Discord } from "discord0";

const app = new Discord();

app.command("ping", "Replies with Pong!", () => "Pong!");
app.component("approve:{id}", (c) => c.update(`Approved ${c.params.id}`));

export default app;
```

## Features

- **Interactions router**: slash commands, components, modals, autocomplete,
  and context menus, with typed `c.options` and `CustomId` templates
- **Sub-apps**: put each feature in its own file and mount it with
  `app.route()` to make its commands subcommands
- **Automatic deferrals**: slow handlers are deferred and finished through the
  host's `waitUntil`
- **Scheduled tasks**: `app.task()` cron jobs are written into each host's
  native scheduler on deploy
- **Webhooks**: receive GitHub, Stripe, and other services with
  `app.webhook()`, and Discord webhook events with `app.event()`
- **Localization and monetization**: typed locale maps, `c.locale`, and
  `c.requireEntitlement()`
- **Test helpers**: `discord0/testing` runs your app the way Discord would,
  offline
- **Six hosts**: Cloudflare Workers, Vercel, Netlify, AWS Lambda, Node.js, and
  Bun
- **One CLI**: `init`, `dev --tunnel`, `deploy`, `sync`, `task`, and `test`
- **Errors that say how to fix them**: every error has a stable code, the
  reason for it, and a fix, which suits coding agents

## Quick start

Requirements: [Node.js](https://nodejs.org) 22+ (or [Bun](https://bun.sh)) and
an application from the
[Discord Developer Portal](https://discord.com/developers/applications).

```sh
npx discord0 init my-bot    # --adapter cloudflare (default) | vercel | netlify | aws | node | bun
cd my-bot
npm install
cp .env.example .env        # add your credentials and test server ID
npx discord0 dev --tunnel   # run locally behind a tunnel, sync commands to your test server
npx discord0 deploy         # bundle, upload, and sync commands globally
```

## Usage

### Sub-apps

```ts
// src/features/tickets.ts
export const tickets = new Discord()
  .command("open", "Open a ticket", () => "Opened")
  .command("close", "Close a ticket", () => "Closed");

// src/index.ts
app.route("ticket", "Manage tickets", tickets); // /ticket open, /ticket close
```

### Scheduled tasks

```ts
app.task("standup", "0 13 * * 1-5", (c) => c.send(channelId, "Standup!"));
```

### Webhooks from other services

```ts
app.webhook("/webhooks/github", { verify: verifyHmac({ ... }) }, (c) => {
  c.waitUntil(c.send(channelId, "New push!"));
  return new Response(null, { status: 202 });
});
```

### Webhook events from Discord

```ts
app.event("APPLICATION_AUTHORIZED", (c) => {
  console.log(`${c.data.user.username} installed the app`);
});
```

### Localization and entitlements

```ts
const hello = { "en-US": "Hello!", fr: "Bonjour !" } as const;

app.command(
  {
    name: "hello",
    description: "Say hello",
    name_localizations: { fr: "bonjour" },
  },
  (c) => hello[c.locale] ?? hello["en-US"],
);

app.command("pro", "Premium feature", async (c) => {
  if (!(await c.requireEntitlement(skuId))) return; // replies with a premium button
  return "Welcome to pro.";
});
```

### Testing

```ts
import { expect, test } from "bun:test";

import { createTestClient } from "discord0/testing";

import app from "./index";

const client = createTestClient(app);

test("/ping replies with Pong!", async () => {
  const result = await client.command("ping");
  expect(result.reply).toEqual({ content: "Pong!" });
});
```

The helpers return plain data, so any test runner works.

### Shared rate limits

On serverless hosts, many isolates can share one bot token. Pass a
`rateLimitStore` so they share Discord's 50 req/s global cap:

```ts
import { Discord, MemoryRateLimitStore } from "discord0";

const app = new Discord({ rateLimitStore: new MemoryRateLimitStore() }); // or Redis / Durable Object
```

## Documentation

The docs live in [`apps/docs`](apps/docs/src/content/docs). Run `bun run docs`
to browse them locally.

| Topic           | Guide                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Getting started | [Quick start](apps/docs/src/content/docs/start/quick-start.mdx), [Credentials](apps/docs/src/content/docs/start/credentials.md), [Local development](apps/docs/src/content/docs/start/local-development.md), [Deploy](apps/docs/src/content/docs/start/deploy.mdx)                                                                                                                         |
| Features        | [Sub-apps](apps/docs/src/content/docs/guides/features.md), [Scheduled tasks](apps/docs/src/content/docs/guides/scheduled-tasks.md), [Webhooks](apps/docs/src/content/docs/guides/webhooks.md), [Discord events](apps/docs/src/content/docs/guides/events.md), [Deferred work](apps/docs/src/content/docs/guides/deferred-work.md), [Testing](apps/docs/src/content/docs/guides/testing.md) |
| Configuration   | [`discord0.config.ts`](apps/docs/src/content/docs/guides/configuration.md), [Switching adapters](apps/docs/src/content/docs/guides/switching-adapters.md), [CLI reference](apps/docs/src/content/docs/reference/cli.md), [Errors](apps/docs/src/content/docs/reference/errors.md), [AI agents](apps/docs/src/content/docs/guides/ai-agents.md)                                             |
| Hosts           | [Cloudflare](apps/docs/src/content/docs/adapters/cloudflare.md), [Vercel](apps/docs/src/content/docs/adapters/vercel.md), [Netlify](apps/docs/src/content/docs/adapters/netlify.md), [AWS](apps/docs/src/content/docs/adapters/aws.md), [Node.js](apps/docs/src/content/docs/adapters/node.md), [Bun](apps/docs/src/content/docs/adapters/bun.md)                                          |

## For AI agents

discord0 is designed so that coding agents can use it without help:

- **A bundled primer.** `node_modules/discord0/skills/discord0/SKILL.md`
  covers the mental model, an API cheat sheet, and the mistakes agents often
  make. Every project `discord0 init` creates has an `AGENTS.md` that points to
  it.
- **Errors that explain themselves.** Each error starts with a stable code,
  then says what went wrong, why, and how to fix it:

  ```text
  [APP_SEALED] This app is sealed because it was mounted with route("ticket")
    Why: `app.route()` copies a sub-app's commands, components, tasks, and webhooks when it mounts it. Later registrations would be silently lost, so the sub-app is sealed instead.
    Fix: Register every handler on the sub-app before passing it to `app.route()`, and mount inner sub-apps before outer ones.
    Docs: https://github.com/natebabyak/discord0/blob/main/packages/discord0/ERRORS.md#app_sealed
  ```

  Every code is documented in [ERRORS.md](packages/discord0/ERRORS.md), which
  also ships in the package.

- **Offline verification.** `npx discord0 test` with `discord0/testing`
  confirms that a change works without Discord.
- **llms.txt.** The docs site serves `/llms.txt` and `/llms-full.txt`.

See the [AI agents guide](apps/docs/src/content/docs/guides/ai-agents.md).
Agents contributing to this repo should read [AGENTS.md](AGENTS.md).

## Examples

Each example is a workspace package with tests (`bun run test`).

### Simple examples

Small, one-purpose bots that each demonstrate a single feature:

| Example                                       | Shows                                                           |
| --------------------------------------------- | --------------------------------------------------------------- |
| [`ping`](examples/ping)                       | Minimal `/ping` slash command replying with `Pong!`             |
| [`command-options`](examples/command-options) | Typed `c.options`, bounds, optional ephemeral replies           |
| [`autocomplete`](examples/autocomplete)       | `app.autocomplete` filtering dynamic choices as the user types  |
| [`buttons`](examples/buttons)                 | Stateless buttons, `createCustomId`, `c.update()`               |
| [`modals`](examples/modals)                   | `c.showModal`, `createModal`, `app.modal`, `c.text()`           |
| [`context-menus`](examples/context-menus)     | User (`app.user`) and message (`app.message`) right-click menus |
| [`deferred-reply`](examples/deferred-reply)   | `c.defer()`, `c.editReply()`, and `c.followUp()`                |
| [`sub-apps`](examples/sub-apps)               | Splitting commands into a sub-app with `app.route()`            |

### Feature examples

| Example                                                                   | Shows                                                               |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| [`tickets`](examples/tickets)                                             | Sub-apps, Components v2, modals, autocomplete, context menus, hooks |
| [`tasks`](examples/tasks)                                                 | Cron tasks, deferred commands, `app.runTask()`                      |
| [`webhooks`](examples/webhooks)                                           | `app.webhook`, `verifyHmac`, custom verifiers, `c.executeWebhook`   |
| [`events`](examples/events)                                               | `app.event` for installs and entitlements, signed `/events` tests   |
| [`localization-and-entitlements`](examples/localization-and-entitlements) | Typed localizations, `c.locale`, `c.requireEntitlement`             |
| [`rate-limit-store`](examples/rate-limit-store)                           | Upstash Redis and Cloudflare Durable Object rate-limit stores       |

## Packages

| Package                                                       | Description                           |
| ------------------------------------------------------------- | ------------------------------------- |
| [`discord0`](packages/discord0)                               | Router, components, test helpers, CLI |
| [`@discord0/adapter-cloudflare`](packages/adapter-cloudflare) | Cloudflare Workers                    |
| [`@discord0/adapter-vercel`](packages/adapter-vercel)         | Vercel Functions                      |
| [`@discord0/adapter-netlify`](packages/adapter-netlify)       | Netlify Functions                     |
| [`@discord0/adapter-aws`](packages/adapter-aws)               | AWS Lambda (Function URL)             |
| [`@discord0/adapter-node`](packages/adapter-node)             | Self-hosted Node.js server            |
| [`@discord0/adapter-bun`](packages/adapter-bun)               | Self-hosted `Bun.serve` server        |

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup,
scripts, and repo conventions, and [CHANGELOG.md](CHANGELOG.md) for release
history.

## Acknowledgements

discord0 builds on the Discord API spec, discord-api-types, openapi-typescript,
Bun, TypeScript, and Turborepo. See [ACKNOWLEDGEMENTS.md](ACKNOWLEDGEMENTS.md).

## License

[MIT](LICENSE) © 2026 Nate Babyak. Generated projects include the starter's
license.
