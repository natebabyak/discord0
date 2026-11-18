# Discord0

A Discord application framework for serverless deployment. Handle signed HTTP
interactions with a Fetch-compatible endpoint, call Discord through typed REST,
and run tasks from an external scheduler or queue.

The host owns HTTP serving, invocation lifetime, scheduling, and scaling. Discord0
includes no Gateway connections, WebSocket sessions, sharding, persistent server
listeners, or in-process scheduler. Commands are imported explicitly so deployment
bundles do not depend on filesystem discovery. Bun is used for development and tests;
the interaction endpoint uses Web APIs.

## Create a project

Install [Bun](https://bun.sh/docs/installation) 1.4.4 or newer before running
the CLI. Bun 1.4.4 is the tested minimum for installs, `bun check`, local
development, command sync, and deployment builds. Earlier versions are unsupported.
Development and CI use exactly 1.4.4, recorded in `.bun-version`. Generated
projects include the same pin for version managers that support this file.

After publishing to npm:

```sh
bunx discord0 create my-app
cd my-app
bun install
cp .env.example .env
# Fill in DISCORD_PUBLIC_KEY, DISCORD_BOT_TOKEN and APPLICATION_ID.
bun run typecheck
bun run sync --global
bun dev
```

Run `bunx discord0 create` in an empty directory to initialize it directly, or
pass a directory name to create a new project. Use `--help` for usage. The CLI
refuses to overwrite files or non-empty directories. It copies the starter
without installing dependencies or contacting Discord.

From the repository root, run
`bun bin/create.mjs create my-app` instead.

The [starter](template/README.md) includes `/ping` and a single `src/index.ts`:

```ts
import { createApp } from "discord0";

import { commands } from "./commands";

export const app = createApp({ commands });
```

`createApp` configures command routing and a signed HTTP endpoint. It reads
`DISCORD_PUBLIC_KEY` (or `PUBLIC_KEY`), or accepts an explicit `publicKey` option.
Importing the app starts no server and does not sync commands. Production hosts
forward standard `Request` objects to `app.fetch(request, execution)` and receive
standard `Response` objects. The optional execution context contains only the
current invocation's `waitUntil` hook. Both `createApp` and `httpFeature` use the
same HTTP implementation; `createInteractionHandler` accepts this context too.

## Library runtime and bundler requirements

The package publishes TypeScript source through its exports, with no compiled
JavaScript distribution. Use a runtime that loads TypeScript, such as Bun 1.4.4,
or a bundler that transpiles TypeScript dependencies in `node_modules` and resolves
extensionless imports. The type definitions require TypeScript 7.

The library uses Fetch APIs, Web Streams, and Web Crypto with Ed25519 support.
The default credential lookup uses `process.env`. The deployment CLI builds for
Cloudflare Workers with `nodejs_compat` and Node.js 22 on Vercel and Netlify.
These hosts run the generated JavaScript bundles without Bun. For a custom host,
provide those APIs and an invocation lifetime hook for deferred replies.

The Bun CLI requirement applies to development and build tooling separately
from the deployed library. Plain Node.js execution of the package source is
unsupported. The deployment command bundles the TypeScript dependencies for you;
custom builds must do the same. Honor `sideEffects: false` to omit unused features.

## Deploy from the command line

From your application directory:

```sh
bunx discord0 deploy cloudflare --dry-run
bunx discord0 deploy cloudflare
bunx discord0 deploy vercel --prod
bunx discord0 deploy netlify --prod
```

`deploy <provider> [entrypoint]` bundles the named `app` export (default:
`src/index.ts`) into `.discord0/<provider>`, generates the provider entry point
and configuration, and invokes the official CLI through `bun x`. `--dry-run`
builds without uploading. `--prod` deploys to production on Vercel and Netlify;
the default stays preview/draft. Cloudflare Workers always deploy live, so `--prod`
has no effect there. Other provider flags go after `--`. Runtime
credentials must be configured in the provider; local `.env` files are not copied
or inlined. See the [starter guide](template/README.md#deploy) for authentication,
secrets, generated files, and deployment limits.

After a successful deploy, the CLI prints `Interactions endpoint: https://YOUR-HOST/interactions`
from the provider's output. Set that URL as your Discord application's Interactions
Endpoint URL, then try `/ping`. If the CLI cannot find a URL, it prints a provider
hint for finding the host URL and appending `/interactions`.

For existing provider projects, import the adapters directly:

```ts
// Cloudflare module Worker (with process.env enabled in the provider config)
import { cloudflareAdapter } from "discord0/adapters/cloudflare";

import { app } from "./src/index";
export default cloudflareAdapter(app);
```

```ts
// Vercel api/interactions.ts; install @vercel/functions in your project.
import { waitUntil } from "@vercel/functions";
import { vercelAdapter } from "discord0/adapters/vercel";

import { app } from "../src/index";
export default vercelAdapter(app, waitUntil);
// Configure a rewrite from /interactions to /api/interactions.
```

```ts
// Netlify functions/interactions.ts
import { netlifyAdapter } from "discord0/adapters/netlify";

import { app } from "../src/index";
export default netlifyAdapter(app);
export const config = { path: "/interactions" };
```

Adapters accept any `FetchApplication`, including an app composed with
`createClient` and `httpFeature`. They are also exported from `discord0`.
`cloudflareAdapter` additionally accepts a factory `(env) => app` for explicit
Worker bindings; the factory runs for each request, so cache clients yourself
when sharing rate limits within a Worker instance.

The adapters follow the [Cloudflare Worker environment API](https://developers.cloudflare.com/workers/configuration/environment-variables/),
[Vercel Fetch handler API](https://vercel.com/docs/functions), and
[Netlify Functions API](https://docs.netlify.com/build/functions/api/).

## Local development

For local development, `bun dev` serves `/interactions` on port 3000 with hot
reload (`PORT` overrides the port). The scripts use `discord0 dev src/index.ts`
and `discord0 sync src/index.ts --global`; no `dev.ts` or `sync.ts` is needed. Sync reads
the commands from the entry point's exported `app`. Choose exactly one scope:
`bun run sync --global` or `bun run sync --guild YOUR_SERVER_ID`.
The CLI ignores `GUILD_ID` and `DISCORD_GUILD_ID`. Use an HTTPS
tunnel to let Discord reach the local endpoint.

Projects generated from this private checkout use a `file:` dependency on the
checkout. A published copy of the framework uses its matching package version.

## HTTP interactions

```ts
import {
  commandsFeature,
  createClient,
  createCommand,
  createInteractionHandler,
  interactionsFeature,
} from "discord0";

const ping = createCommand({ name: "ping", description: "Ping" }).handler(
  async ({ ctx }) => {
    await ctx.reply("Pong!");
  },
);

// Define the application once per worker instance.
const app = createClient({
  features: {
    interactions: interactionsFeature(),
    commands: commandsFeature({ commands: [ping] }),
  },
});

// Example worker entry point; adapt the signature to your host.
export default {
  fetch(
    request: Request,
    env: { PUBLIC_KEY: string },
    execution: { waitUntil(completion: Promise<void>): void },
  ) {
    return createInteractionHandler(app.router, {
      publicKey: env.PUBLIC_KEY,
      waitUntil: (completion) => execution.waitUntil(completion),
    })(request);
  },
};
```

Set the application's public HTTPS Interactions Endpoint URL to `/interactions`.
HTTP requests are checked for Ed25519 signatures, timestamp freshness, body size,
and payload shape. Initial responses are returned inline.

Slow message handlers defer after two seconds; a later `reply` edits the original
message through REST. Pass the host's lifetime hook as `waitUntil` so work can
finish after the initial response. Bind it to the current invocation as above.
Hosts without that hook must keep the invocation alive until the dispatch's
`completion` settles. Configure `autoDeferAfterMs` and `autoDeferEphemeral` on
`interactionsFeature()`. Automatic deferrals are ephemeral by default.

Select `httpFeature({ publicKey })` alongside interactions and mount `app.fetch`,
passing the current invocation's execution context. A creation-time `waitUntil`
remains supported; an invocation context takes precedence when both are supplied.
`createInteractionHandler` supports invocation-specific credentials and hooks.
Its `InteractionHandlerOptions` also accepts `path`, `maxBodyBytes` (default:
1,048,576), and `maxTimestampAge` in seconds (default: 300).

## Select features

Every client includes typed REST and rate limiting. Select optional APIs explicitly:

| Feature                         | Adds                                                     | Requires     |
| ------------------------------- | -------------------------------------------------------- | ------------ |
| `interactionsFeature(options)`  | `router.dispatch`, `router.route`                        | None         |
| `commandsFeature({ commands })` | `register`, `commands`, command and autocomplete routing | Interactions |
| `componentsFeature()`           | `component(id, handler)` and component routing           | Interactions |
| `modalsFeature()`               | `modal(id, handler)` and modal submission routing        | Interactions |
| `httpFeature(options)`          | Signed HTTP `fetch` handler                              | Interactions |
| `tasksFeature({ tasks })`       | `registerTask`, `runTask`, `tasks`                       | None         |

```ts
import { createClient } from "discord0";

const app = createClient({
  features: {},
  rest: { token: "your-bot-token" },
});
await app.rest.GET("/users/@me");
```

An empty selection exposes only `rest`, `features`, and `shutdown()`. Features
never start a listener, sync commands, or schedule jobs. `shutdown()` runs selected
features' cleanup hooks in reverse dependency order; it is not required after
every invocation.

Use `clientFeatures({...})` to preserve inference for shared selections and
`Client<typeof features>` to name the resulting client type. Selection keys may
be aliases; each feature's `name` identifies it. `app.features` is a frozen
snapshot. Dependencies must be selected explicitly. TypeScript checks dependency
contracts; runtime checks reject missing dependencies, duplicates, cycles,
conflicts, and API collisions before initialization.

## Commands and interaction handlers

`createCommand({ name, description }).options([...]).handler(({ ctx, input }) => ...)`
infers required and optional options, choice literals, and nested subcommands.
Entity options contain IDs; resolved entities are on
`ctx.interaction.data.resolved`. Context menus use `createCommand({ name, type: 2 })`
for users or `type: 3` for messages.

`.validator(schema)` accepts Standard Schema v1 validators, including asynchronous
validators, and passes transformed output to the handler as `input`.
`.autocomplete(ctx => ctx.choices([...]))` callbacks run with `commandsFeature()`;
autocomplete without a callback returns an empty result.

Message contexts provide `reply`, `replyEphemeral`, `defer`, `editReply`, `getReply`,
`deleteReply`, and `followUp`. Commands and components can open a modal with
`showModal(createModal(...))`; select `modalsFeature()` to handle submissions.
Register handlers through `app.component(id, handler)` or `app.modal(id, handler)`,
with either an exact custom ID or a custom ID template (see below).
Component contexts provide `update` and `deferUpdate`; modal submissions support
those methods when opened from a message. `ctx.text(id)` reads submitted text.

Handlers and registrations live in each worker instance. Keep durable application
state in host-provided storage and encode any routing state needed by later
component or modal invocations in their custom IDs or durable storage.

## Reusable message components

Compose [Discord Components v2](https://docs.discord.com/developers/components/overview)
with plain-data factories from `discord0` or `discord0/components`. No client or
feature registration is needed to build messages.

```ts
import {
  ButtonStyle,
  createActionRow,
  createButton,
  createComponentMessage,
  createContainer,
  createCustomId,
  createSection,
  createSeparator,
  createTextDisplay,
  createThumbnail,
} from "discord0";

const helpLink = createButton({
  style: ButtonStyle.Link,
  label: "Help",
  url: "https://example.com/help",
});

// One template builds every approve button's ID and routes them all.
export const approve = createCustomId("approve:{itemId}");

// Reuse ordinary functions for layouts with dynamic content and routing IDs.
export function reviewMessage(item: {
  id: string;
  title: string;
  image: string;
}) {
  return createComponentMessage(
    [
      createContainer(
        [
          createSection(
            [createTextDisplay(`## ${item.title}\nReady for review.`)],
            createThumbnail(item.image, { description: item.title }),
          ),
          createSeparator(),
          createActionRow([
            createButton({
              custom_id: approve.id({ itemId: item.id }),
              label: "Approve",
            }),
            helpLink,
          ]),
        ],
        { accent_color: 0x5865f2 },
      ),
    ],
    { allowed_mentions: { parse: [] } },
  );
}

// Inside a command handler:
// await ctx.reply(reviewMessage(item));
// await ctx.replyEphemeral(reviewMessage(item));
// await ctx.editReply(reviewMessage(item));
// await ctx.followUp(reviewMessage(item));
// Inside a component handler: await ctx.update(reviewMessage(item));

// Handles approve:123, approve:456, and so on. ctx.params.itemId is a string.
app.component(approve, async (ctx) => {
  const item = await loadItem(ctx.params.itemId);
  await ctx.update(reviewMessage(item));
});
```

`createComponentMessage(components, options?)` sets `MessageFlags.IsComponentsV2`
while preserving other flags. Its result also works as the body of a typed
`rest.POST("/channels/{channel_id}/messages", ...)` call. All factories copy their
inputs, including nested arrays and objects, so editing a message cannot change
a shared component or another message. Results are ordinary JSON-compatible
objects; no serialization method or builder lifecycle is required.

| Factory                                                                                  | Arguments                                                                                         |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `createTextDisplay`                                                                      | Markdown content, optional `id`                                                                   |
| `createButton`                                                                           | Options with `custom_id` (primary by default), or explicit link/premium style with `url`/`sku_id` |
| `createActionRow`                                                                        | Array of 1–5 buttons or one select, optional `id`                                                 |
| `createSection`                                                                          | Array of 1–3 text displays, a button or thumbnail accessory, optional `id`                        |
| `createContainer`                                                                        | Array of child components, optional `accent_color`, `spoiler`, `id`                               |
| `createThumbnail`                                                                        | Media URL, optional `description`, `spoiler`, `id`                                                |
| `createMediaGallery`                                                                     | Array of 1–10 URLs or `{ media: { url }, description?, spoiler? }` items, optional `id`           |
| `createFile`                                                                             | `attachment://filename`, optional `spoiler`, `id`                                                 |
| `createSeparator`                                                                        | Optional `divider`, `spacing` (`SeparatorSpacingSize.Small`/`Large`), `id`                        |
| `createStringSelect`                                                                     | Custom ID, array of `{ label, value, ... }` options, optional select settings                     |
| `createUserSelect`, `createRoleSelect`, `createMentionableSelect`, `createChannelSelect` | Custom ID, optional select settings                                                               |

Options use Discord's field names, such as `min_values`, `max_values`,
`default_values`, `channel_types`, and `disabled`. Place selects inside an action
row. Register interactive custom IDs using `app.component(id, handler)` with
`componentsFeature()` selected. Link and premium buttons do not invoke handlers. File and attachment media references require
uploading the corresponding files through REST's multipart support.

### Custom ID templates

On serverless hosts the custom ID is often the only state a component carries.
`createCustomId(template)` builds and parses a family of IDs from one template,
so the two cannot drift apart. Segments are separated by `:`, and `{name}`
segments are parameters: `approve:{itemId}` matches `approve:123` but not
`approve`, `approve:`, or `approve:1:2`.

- `template.id(params)` builds an ID. It rejects empty values, values containing
  `:`, and IDs over Discord's 100-character limit.
- `app.component(template, handler)` and `app.modal(template, handler)` route
  every matching ID. `ctx.params` has one typed `string` per parameter; exact
  registrations get empty params.
- Exact IDs take precedence over templates. Registering a template that could
  match the same ID as another template, such as `approve:{itemId}` and
  `{action}:{itemId}`, throws, like a duplicate exact ID.

The factories check field and layout limits. The message helper also checks the
40-component total (including nested components), 4,000 characters across text
displays, and unique nonzero numeric IDs and interactive custom IDs. Raw typed
components can be mixed with factory results and are validated on composition.
Discord generates numeric IDs when omitted or zero.

V2 messages cannot include legacy `content`, `embeds`, polls, or stickers; the
message helper rejects these fields. Use text displays and containers instead.
The v2 flag cannot be removed after sending. To convert an existing legacy
message, explicitly clear its legacy fields in the edit payload, for example
`ctx.editReply({ ...reviewMessage(item), content: null, embeds: [] })`.
Existing string replies and raw message payloads continue to work as before.

## Command deployment

Sync command definitions in a separate deployment script:

```ts
import { createClient, syncCommands } from "discord0";

import { commands } from "./commands";

const app = createClient({
  features: {},
  rest: { token: process.env.BOT_TOKEN },
});
await syncCommands(app.rest, commands, {
  applicationId: process.env.APPLICATION_ID,
  // guildId: "development-guild-id",
});
```

Sync bulk-replaces definitions in the chosen global or guild scope. It accepts an
explicit application ID, reads environment aliases, or fetches the current
application when needed. Do not sync during interaction requests.

REST accepts an explicit token or reads `DISCORD_BOT_TOKEN` / `BOT_TOKEN` / `DISCORD_TOKEN` where
`process.env` exists. `httpFeature` accepts an explicit public key or reads
`PUBLIC_KEY` / `DISCORD_PUBLIC_KEY`; command sync also recognizes
`APPLICATION_ID` / `DISCORD_APPLICATION_ID`. Pass credentials explicitly on hosts
that use environment bindings.

## Externally invoked tasks

```ts
import { createClient, createTask, tasksFeature } from "discord0";

const digest = createTask({
  expression: "0 9 * * *",
  timezone: "America/Toronto",
}).handler(async ({ ctx }) => {
  // Use ctx.rest to deliver the digest.
});

const app = createClient({
  features: { tasks: tasksFeature({ tasks: { digest } }) },
  rest: { token: "your-bot-token" },
});

// Await this from your host's scheduled or queue invocation.
await app.runTask("digest");
```

Cron expressions and timezones are metadata for deployment tooling. Configure
your external scheduler separately; Discord0 starts no timers for scheduling.
Add `.validator(schema)` to validate and transform task payloads. Without a
validator, only undefined input is accepted. Errors propagate to the caller.
Use durable storage for deduplication when your host can retry invocations.

`createTask` requires a five-field cron expression and accepts an optional IANA
timezone (default: `UTC`); invalid values throw when the task is created.
`registerTask` adds tasks after creation, `tasks` returns a snapshot of the
registry, and duplicate or unknown task names throw. Tasks are a supported
feature, also available from the `discord0/tasks` subpath. The
[Tasks example](examples/tasks/README.md) runs a task from the command line.

## REST and rate limits

`app.rest.GET`, `POST`, `PUT`, `PATCH`, and `DELETE` infer paths, parameters,
request bodies, and responses from the generated Discord OpenAPI schema.
`DiscordAPIError` exposes `status`, `code`, `message`, and `errors`. Empty 204
responses return no data. Pass `signal` to cancel a request.

Every REST client has bucket queues, major-resource isolation, a default global
cap of 50 bot requests per second, and bounded HTTP 429 retries. Configure
`maxRetries` and `offsetMs` in `rest` options. Limits are in memory per client;
concurrent serverless instances using the same token need external coordination
to enforce a shared limit. An existing `DiscordREST` can be injected as `rest`.
Other failures propagate without replaying potentially non-idempotent operations.

Bot credentials are omitted from interaction and webhook token routes. Upload
files with a per-request `bodySerializer` returning `FormData` containing
`payload_json` and `files[n]`, including across rate limit retries.

## Package entry points

Import the public API and generated schema types from the package root:

```ts
import {
  clientFeatures,
  type components,
  createClient,
  createCommand,
  createTask,
  httpFeature,
  type paths,
  syncCommands,
  tasksFeature,
} from "discord0";
```

Root named imports are tree-shakeable with a bundler that honors `sideEffects`.
Schema imports are type-only and add no runtime code. Bundle tests compare root
imports with the existing subpaths and verify that unselected routing, tasks,
and command sync implementations are omitted from interaction workers.
The `core`, `commands`, `commands/sync`, `components`, `features/*`, `adapters/*`, `tasks`, and `schema`
subpaths remain available for compatibility.

## Development

Use Bun 1.4.4 from `.bun-version`, the same version CI installs through
[`setup-bun`](https://github.com/oven-sh/setup-bun#using-version-file).
Confirm `bun --version` prints `1.4.4` before installing dependencies.

```sh
bun install --frozen-lockfile
bun run typecheck
bun test ./tests
bun run test:starter
```

Run these commands from the repository root. Source, CLI, tests, and starter
code live in `src`, `bin`, `tests`, and `template`.
Regenerate `src/generated/discord-api.d.ts` with `bun run schema`.

```sh
bun run format        # Format files
bun run format:check  # Check formatting without writing
bun run lint          # Check for lint issues
bun run lint:fix      # Apply automatic lint fixes
```

Formatting uses Oxfmt and linting uses Oxlint. Both skip the generated Discord API
schema. Their settings live in `.oxfmtrc.json` and `.oxlintrc.json`.

The root package is private. Run `bun pm pack` to package the framework, CLI,
and starter template for local use.

The [Ping example](examples/ping/README.md) and
[Tasks example](examples/tasks/README.md) use the local framework through a
`file:../..` dependency. They are standalone examples, outside a Bun workspace.
Run `bun install --frozen-lockfile` and `bun run typecheck` in each example
after installing the root dependencies; run `bun run test` in `examples/tasks`
as well. CI checks the root and both examples.

`bun run test:starter` runs the integration test in `integration-tests/starter.test.ts`.
The test packs the package into a temporary directory, generates
a project from the packed CLI, installs its dependencies, repeats the install
with `--frozen-lockfile`, typechecks, and builds all three deployment targets.
It requires registry access and does not deploy or contact Discord.
`bun test ./tests` and `bun run test` run the suite that needs no registry access.

## License

Discord0 and its bundled starter code use the [MIT License](LICENSE),
copyright 2026 Nate Babyak. Generated projects include the starter's license.
