# Discord0

A minimal, [Hono](https://hono.dev)-style router for Discord HTTP interactions,
deployed to serverless hosts.

```ts
import { Discord } from "discord0";

const app = new Discord();

app.command("ping", "Replies with Pong!", () => "Pong!");
app.component("approve:{id}", (c) => c.update(`Approved ${c.params.id}`));

export default app;
```

A feature can live in its own file as a sub-app, mounted with `app.route()`.
Its commands become subcommands, and their handlers keep flat, typed
`c.options`:

```ts
// src/features/tickets.ts
export const tickets = new Discord()
  .command("open", "Open a ticket", () => "Opened")
  .command("close", "Close a ticket", () => "Closed");

// src/index.ts
app.route("ticket", "Manage tickets", tickets); // /ticket open, /ticket close
```

Mounting seals the sub-app, so register everything on it first.
[Features in their own files](apps/docs/src/content/docs/guides/features.md)
covers nested groups, `route(subApp)` without a name, and the limits it checks.

Scheduled tasks run on a cron schedule. `discord0 deploy` writes each one into
the host's scheduler (Cloudflare Cron Triggers, Vercel Cron Jobs, Netlify
scheduled functions, or EventBridge Scheduler on AWS), and the Node.js and Bun
servers run them in process:

```ts
app.task("standup", "0 13 * * 1-5", (c) => c.send(channelId, "Standup!"));
```

[Scheduled tasks](apps/docs/src/content/docs/guides/scheduled-tasks.md) covers
time zones and each host's limits.

Webhook routes accept requests from other services, such as GitHub or Stripe,
and post to Discord without a REST client. `discord0 deploy` routes each path
on every host:

```ts
app.webhook("/webhooks/github", { verify: verifyHmac({ ... }) }, (c) => {
  c.waitUntil(c.send(channelId, "New push!"));
  return new Response(null, { status: 202 });
});
```

[Webhooks from other services](apps/docs/src/content/docs/guides/webhooks.md)
covers verification, the handler's context, and each host's routing.

Webhook events from Discord, such as `APPLICATION_AUTHORIZED` or
`ENTITLEMENT_CREATE`, arrive as signed HTTP requests with no Gateway. The app
serves them at `/events`, checks their signature, answers `204`, and runs the
handler through the host's `waitUntil`:

```ts
app.event("APPLICATION_AUTHORIZED", (c) => {
  console.log(`${c.data.user.username} installed the app`);
});
```

`discord0 deploy` prints the Webhook Events URL next to the Interactions
endpoint. Paste it into **Endpoint URL** on your app's **Webhooks** page in the
Developer Portal, then turn on **Events** and enable each type you handle.
[Webhook events from Discord](apps/docs/src/content/docs/guides/events.md)
covers the event context, `eventsPath`, and testing.

## Localization and entitlements

Command names, descriptions, options, and choices accept
`name_localizations` / `description_localizations` keyed by Discord locale
codes (`en-US`, `fr`, …). A typo like `en_US` fails to compile.

Interaction contexts expose `c.locale` and `c.guildLocale`. Pick reply text
from a plain map; discord0 does not ship an i18n library:

```ts
const hello = { "en-US": "Hello!", fr: "Bonjour !" } as const;

app.command(
  {
    name: "hello",
    description: "Say hello",
    name_localizations: { fr: "bonjour" },
    description_localizations: { fr: "Dire bonjour" },
  },
  (c) => hello[c.locale] ?? hello["en-US"],
);
```

Monetized apps get `c.entitlements`, `c.hasEntitlement(skuId)`, and
`c.requireEntitlement(skuId)`, which replies with a premium button when the
user lacks the SKU:

```ts
app.command("pro", "Premium feature", async (c) => {
  if (!(await c.requireEntitlement(skuId))) return;
  return "Welcome to pro.";
});
```

## Testing

`discord0/testing` runs an app the way Discord would, with no Discord and no
network. It builds typed interaction payloads (slash commands with options,
components, modal submits, and autocomplete), sends them through `app.fetch` as
requests signed with a test key or straight to `app.dispatch`, and records what
the handler sent: the inline response, deferrals, edits, and follow-ups. REST
calls go to a fake that answers like Discord, and `client.runTask()` runs a
scheduled task against the same fake:

```ts
import { expect, test } from "bun:test";

import { createTestClient } from "discord0/testing";

import app from "./index";

const client = createTestClient(app);

test("/ping replies with Pong!", async () => {
  const result = await client.command("ping");
  expect(result.reply).toEqual({ content: "Pong!" });
});

test("standup posts a reminder", async () => {
  const { messages } = await client.runTask("standup");
  expect(messages[0]?.data.content).toBe("Standup!");
});
```

The helpers return plain data and don't depend on `bun:test`, so bring any
runner and assertions. The starter ships the `/ping` test above, runs it with
`npm test` (`discord0 test`, which runs `bun test` on the Bun that comes with
`discord0`), and [`examples/tasks`](examples/tasks) tests a scheduled task.
`discord0/testing` is a separate entry point, so deployed bundles leave it out.
[Testing](apps/docs/src/content/docs/guides/testing.md) covers every helper,
the result fields, and faking Discord's answers.

## Shared rate limits across isolates

Discord's bot-wide cap is 50 requests per second per token. discord0 tracks
that window (and per-route buckets) in memory on each REST client. A single
long-lived process is fine with the default. On serverless hosts, though, a
traffic spike can wake many cold isolates that each believe they have the full
budget, and they hit 429s or a temporary Cloudflare ban together.

When more than one concurrent isolate shares the same bot token, pass a
`rateLimitStore` so they coordinate:

```ts
import { Discord, MemoryRateLimitStore } from "discord0";

const app = new Discord({
  rateLimitStore: new MemoryRateLimitStore(), // or your Redis / Durable Object store
});
```

`MemoryRateLimitStore` is the in-process default; give the same instance to
every client in one process when you construct more than one. For Redis or a
Cloudflare Durable Object, see
[`examples/rate-limit-store`](examples/rate-limit-store). The limiter skips the
store when local state already requires waiting, and contacts it when taking a
global slot or persisting bucket / global-reset updates — so a remote backend
does not add a round trip to every request that was already going to wait.

## Quick start

You need [Node.js](https://nodejs.org) 22 or newer (or [Bun](https://bun.sh))
and an application from the [Discord Developer Portal](https://discord.com/developers/applications).

```sh
npx discord0 init my-bot    # --adapter vercel | netlify | aws | node | bun (default: cloudflare)
cd my-bot
npm install
cp .env.example .env        # fill in your credentials and test server ID
npx discord0 dev --tunnel   # serve /interactions locally, open a Quick Tunnel, sync to your test server
npx discord0 deploy         # bundle, upload with the provider's CLI, and sync commands globally
```

The documentation in [`apps/docs`](apps/docs/src/content/docs) walks through
each step, from credentials and HTTPS tunnels (`dev --tunnel`) to deploying,
`discord0.config.ts`, switching adapters, and each host's limits on deferred
work. Run `bun run docs` in this repo to browse it locally.

## Examples

Each example in `examples/` is a workspace package that shows a group of
features together, with `discord0/testing` tests you can run via `bun run test`:

| Example                                                                            | Features shown                                                                                                                                                      |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`examples/tickets`](examples/tickets)                                             | Sub-apps & nested subcommand groups (`app.route`), Components v2, `CustomId` templates, modals, autocomplete, context menus, custom `messages`, and lifecycle hooks |
| [`examples/tasks`](examples/tasks)                                                 | Cron scheduled tasks (`app.task`), deferred slash commands (`c.defer`), and `app.runTask()`                                                                         |
| [`examples/webhooks`](examples/webhooks)                                           | Outside-API webhooks (`app.webhook`), `verifyHmac`, custom verifiers, `c.waitUntil`, `c.send`, and `c.executeWebhook`                                               |
| [`examples/events`](examples/events)                                               | Discord HTTP webhook events (`app.event`) for installs and entitlements, sub-app fan-out, and signed `/events` tests                                                |
| [`examples/localization-and-entitlements`](examples/localization-and-entitlements) | Typed command/option/choice localizations, `c.locale` & `c.guildLocale`, `c.hasEntitlement`, and `c.requireEntitlement`                                             |
| [`examples/rate-limit-store`](examples/rate-limit-store)                           | Reference `RateLimitStore` backends (Upstash Redis & Cloudflare Durable Object) for sharing the global cap across isolates                                          |

## Packages

| Package                                                       | Contents                                          |
| ------------------------------------------------------------- | ------------------------------------------------- |
| [`discord0`](packages/discord0)                               | The router, components, test helpers, and the CLI |
| [`@discord0/adapter-cloudflare`](packages/adapter-cloudflare) | Cloudflare Workers                                |
| [`@discord0/adapter-vercel`](packages/adapter-vercel)         | Vercel Functions                                  |
| [`@discord0/adapter-netlify`](packages/adapter-netlify)       | Netlify Functions                                 |
| [`@discord0/adapter-aws`](packages/adapter-aws)               | AWS Lambda (Function URL)                         |
| [`@discord0/adapter-node`](packages/adapter-node)             | A Node.js server you run yourself                 |
| [`@discord0/adapter-bun`](packages/adapter-bun)               | A `Bun.serve` server you run yourself             |

## Development

This is a [Turborepo](https://turborepo.com) monorepo with Bun workspaces. Use
Bun 1.4.4, pinned by `packageManager` in `package.json` and installed by CI.

```sh
bun install --frozen-lockfile
bun lint              # Bun's built-in linter (Bun canary only, for now)
bun run typecheck     # bun check (type checking) in every package
bun run test          # bun test in every package
bun run format        # bun fmt
bun run format:check  # bun fmt --check
bun run test:starter  # packs every package, generates a starter, installs, and builds each target
bun run test:managers # follows the README with npm, pnpm, Yarn, and Bun (needs Node.js, pnpm, and Yarn)
bun run build         # builds the docs site in apps/docs
bun run docs          # serves the docs site locally with hot reload
```

Formatter and linter settings live in the `[fmt]` and `[lint]` sections of
`bunfig.toml`, which skip the generated Discord OpenAPI types. `bun lint` ships
only in Bun canary builds so far; CI runs it with canary in a separate job, and
on a stable Bun it fails with `Script not found "lint"`. Don't add a `lint`
package script that calls `bun lint`: on stable Bun, that script calls itself
forever. Regenerate the OpenAPI types (exported as `discord0/openapi`) with
`bun run openapi` in `packages/discord0`. `test:starter` needs registry access;
it never deploys or contacts Discord.

Packages publish their TypeScript source. The `discord0` binary is
`bin/discord0.js`, plain JavaScript so Node.js can start it from `npx`; it runs
the TypeScript CLI on Bun, falling back to the `@oven/bun-*` binary pinned in
`optionalDependencies` (keep it at the `packageManager` version). Pack and
publish with Bun, which replaces the adapters' `workspace:^` peer ranges with
the released version.

The documentation site in `apps/docs` is a [Starlight](https://starlight.astro.build)
site that can use Svelte components through `@astrojs/svelte`. It isn't
deployed yet; run it locally with `bun run docs`. It isn't published to npm,
and the packages ship without READMEs: this file is the only one.

All packages are private until published. Projects generated from this checkout
depend on it through `file:` paths into `packages/`. After publish, the same
`npx discord0 init` writes matching registry versions (`^0.1.0`) instead.

## License

Discord0 and its starter code use the [MIT License](LICENSE), copyright 2026
Nate Babyak. Generated projects include the starter's license.
