# Discord0

A progressive Discord framework for Bun. Every client includes typed REST and rate
limiting. Pass optional capabilities to `createClient` through a `features` object;
the returned type exposes their APIs, and unused implementations can be removed by
your bundler. Commands and jobs use `createCommand` and `createTask`.

## Create a project

From this checkout:

```sh
bun packages/discord0/bin/create.mjs my-bot
```

Or run `node packages/discord0/bin/create.mjs my-bot` directly. The package also exposes
the `discord0 create <directory>` binary when installed. Use `--help` for usage or
`.` to initialize an empty current directory.

The CLI copies the package's local `template/`, sets the package name,
and refuses to overwrite non-empty directories or files. The starter includes
`/ping`, explicit HTTP features, a separate command-sync script, and an example
scheduled task. It does not install dependencies, initialize Git, or call Discord.

Open the generated directory and run `bun install`, copy `.env.example` to `.env`,
fill in your credentials, then run `bun run sync` and `bun run dev`. An external
scheduler can invoke `bun run task digest`; no cron timer starts automatically.
See the generated README for setup details.

This private/unversioned workspace produces a local `file:` dependency on the
Discord0 checkout. A published, versioned package produces a matching registry
dependency instead.

## Select your features

```ts
import { createClient } from "discord0";

const app = createClient({
  features: {},
  rest: { token: process.env.BOT_TOKEN },
});

await app.rest.GET("/users/@me");
// app.runTask, app.fetch, and app.startGateway are not part of this type.
```

An empty selection has `rest`, `features`, and `shutdown()`:

```ts
const app = createClient({ features: {} });
```

Feature selections must be objects. Use `clientFeatures` to preserve inference
when sharing a selection, and `Client<typeof features>` when naming its client type:

```ts
import {
  type Client,
  clientFeatures,
  createClient,
  createTask,
  tasksFeature,
} from "discord0";

const digest = createTask({
  expression: "0 9 * * *",
  timezone: "America/Toronto",
}).handler(({ ctx }) => {
  // ctx.rest is the typed Discord REST client.
  console.log("Build the daily digest");
});

const features = clientFeatures({
  jobs: tasksFeature({ tasks: { digest } }),
});
type App = Client<typeof features>;
const app: App = createClient({ features });
await app.runTask("digest");
```

Object keys can be aliases; a feature's `name` identifies it. `app.features` is a
frozen snapshot of that object, preserving its keys and feature definitions.
Dependencies must also be selected. TypeScript checks required and optional
dependency contracts and conflicting transports. Initialization follows dependency
order, independently of object key order. Runtime checks reject arrays, missing
dependencies, duplicate names, cycles, and colliding APIs before they can silently
overwrite another API.

Use literal selections or `clientFeatures(...)` for precise inference. Widened
objects such as `Record<string, AnyFeature>` expose only the core APIs because
their contents cannot be guaranteed statically. Features use explicit types without
global interface augmentation.

## Built-in features

The dependency column lists direct requirements; their requirements must also be
selected. Nothing starts a socket, syncs commands, or schedules jobs automatically.

| Feature                         | Adds                                                      | Requires     |
| ------------------------------- | --------------------------------------------------------- | ------------ |
| `interactionsFeature(options)`  | `router.dispatch`, `router.handle`, `router.route`          | None         |
| `commandsFeature({ commands })` | `register`, `commands`, command and autocomplete routing   | Interactions |
| `componentsFeature()`           | `component(id, handler)` and component routing             | Interactions |
| `modalsFeature()`               | `modal(id, handler)` and modal submission routing          | Interactions |
| `httpFeature(options)`          | Signed HTTP `fetch` handler                                | Interactions |
| `serverFeature({ port })`       | `startServer()` for a Bun listener                         | HTTP         |
| `gatewayFeature(options)`       | `startGateway()` with automatic sharding and resume        | Interactions |
| `tasksFeature({ tasks })`       | `registerTask`, `runTask`, `tasks`                         | None         |

REST is part of core. Command loading and syncing are standalone utilities.

`httpFeature` and `gatewayFeature` are mutually exclusive. `shutdown()` stops the
resources started by selected features in reverse dependency order. Cleanup keeps
running when a hook fails and reports the failures together.

## Commands and HTTP

```ts
import {
  ApplicationCommandOptionType,
  commandsFeature,
  createClient,
  createCommand,
  httpFeature,
  interactionsFeature,
  serverFeature,
  syncCommands,
} from "discord0";

const choose = createCommand({ name: "choose", description: "Choose a move" })
  .options([
    {
      type: ApplicationCommandOptionType.String,
      name: "move",
      description: "Your move",
      required: true,
      choices: [
        { name: "Rock", value: "rock" },
        { name: "Paper", value: "paper" },
      ],
    },
  ])
  .handler(async ({ ctx, input }) => {
    // input.move is "rock" | "paper".
    await ctx.reply(`You chose ${input.move}.`);
  });

const app = createClient({
  features: {
    interactions: interactionsFeature(),
    commands: commandsFeature({ commands: [choose] }),
    http: httpFeature(),
    server: serverFeature({ port: 3000 }),
  },
});

// Sync explicitly on deployment; omit this utility from interaction workers.
await syncCommands(app.rest, app.commands);
app.startServer();
```

Set `BOT_TOKEN`, `PUBLIC_KEY`, and optionally `APPLICATION_ID`. Their old
`DISCORD_TOKEN`, `DISCORD_PUBLIC_KEY`, and `DISCORD_APPLICATION_ID` aliases are also
accepted. Set the application's public HTTPS Interactions Endpoint URL to
`/interactions`. The [runnable example](examples/http.ts) includes commands and a task.

Command options infer required fields, optional fields, choice literals, and nested
subcommand objects. Entity options contain IDs; resolved entities are available on
`ctx.interaction.data.resolved`. Context menus use the same factory with `type: 2`
(user) or `type: 3` (message) and infer the corresponding interaction.

`.validator(schema)` accepts Standard Schema v1 validators, including asynchronous
validators. Handlers receive the validated/transformed output as `input`.

Import `createCommandLoader` from `discord0/commands/loading` for filesystem loading:

```ts
const loadCommands = createCommandLoader(command => app.register(command));
await loadCommands("src/commands/**/*.ts");
```

Each loader remembers loaded files and deduplicates default/named exports of the
same definition. Import `syncCommands` from `discord0/commands/sync` and call
`await syncCommands(app.rest, app.commands, { guildId })` to sync a guild. It accepts
an explicit `applicationId`, reads the environment aliases, or fetches the current
application when needed. Sync bulk-replaces that scope's definitions. A deployment
script can use `createClient({ features: {} })` and pass command definitions
directly, with no interaction or command routing features. These utilities can be
omitted from workers that receive definitions directly.

## Interaction handlers

Message contexts provide `reply`, `replyEphemeral`, `defer`, `editReply`, `getReply`,
`deleteReply`, and `followUp`. Commands and components can open a modal with
`showModal(createModal(...))`; select `modalsFeature()` to handle its submission.

With `componentsFeature()` or `modalsFeature()`, register exact IDs through
`app.component(id, handler)` or `app.modal(id, handler)`. Component contexts provide
`update` and `deferUpdate`. Modal submissions support those methods when opened
from a message, and `ctx.text(id)` reads action-row or label text inputs. Other
submitted fields remain available in the official interaction data types.

Command `.autocomplete(ctx => ctx.choices([...]))` callbacks run automatically with
`commandsFeature()`. Autocomplete without a callback receives an empty result.
Component and modal handlers remain separate implementations, so selecting commands
alone does not import those handlers.

HTTP requests are checked for Ed25519 signatures, timestamp freshness, body size,
and payload shape. Responses are returned inline. Slow message handlers defer
after two seconds, and a later `reply` edits the original message. Configure
`autoDeferAfterMs` and `autoDeferEphemeral` on `interactionsFeature`. Automatic
messages are ephemeral by default; `ctx.defer(false)` explicitly creates a public
reply. Its privacy cannot change afterward.

For a serverless host, select `httpFeature({ publicKey, waitUntil })` and mount
`app.fetch`. Supply the host's lifetime hook so deferred work continues after the
initial response. For request-specific hooks, the lower-level
`createInteractionHandler(app.router, { publicKey, waitUntil })` is also available.
A Bun listener is included only with `serverFeature()`.

See Discord's [interaction response documentation](https://docs.discord.com/developers/interactions/receiving-and-responding).

## REST and rate limiting

`app.rest.GET`, `POST`, `PUT`, `PATCH`, and `DELETE` infer paths, parameters, request
bodies, and response types from the generated Discord OpenAPI schema. API failures
throw `DiscordAPIError` with `status`, `code`, `message`, and `errors`. Empty 204
responses return no data. Pass `signal` to cancel a request.

Rate limiting is built into every created REST client, including the core client
and `createREST()`. Requests use shared bucket queues, major-resource isolation,
Discord's default global cap of 50 bot requests per second, and bounded HTTP 429
retries. The limiter follows Discord's bucket and retry headers. Configure
`maxRetries` and `offsetMs` through `createClient({ features, rest: { maxRetries,
offsetMs } })` or the standalone REST options. An existing `DiscordREST` can also
be passed as `rest`, for example when sharing a client or injecting a test double.

Limits are stored in memory per REST client and shared by all its Gateway shards.
Multiple processes or clients using the same token need external coordination.
Other failures propagate without replaying potentially non-idempotent operations.
Bot credentials are omitted from interaction and webhook
token routes. File uploads use a per-request `bodySerializer` returning `FormData`
with `payload_json` and `files[n]` fields, including across rate limit retries.

See Discord's [rate limit documentation](https://docs.discord.com/developers/topics/rate-limits).

## Tasks and Gateway

`createTask` retains its five-field cron expression and IANA timezone. An external
scheduler invokes `app.runTask(name, payload)`; Discord0 does not start a cron timer.
Add `.validator(schema)` to accept a payload and infer its transformed handler
input. Without a validator, only undefined input is accepted. Task errors propagate
to the invoking worker. Task-only clients select only tasks; core supplies REST,
with no interaction transport or command modules.

Select `gatewayFeature({ token, intents, onDispatch, onError })` with interactions
to use the Gateway. Sharding is built in: `startGateway()` discovers
Discord's recommended shard count and starts every shard with its `[id, count]`
Identify payload. It resolves after all shards reach READY. Identify requests share
the session-start budget and the five-second concurrency buckets returned by
`/gateway/bot`. Exhausted budgets wait for reset and refresh before starting again.
Each shard maintains its own heartbeat, sequence, resumable session, and reconnect
loop. Outbound traffic is capped at 120 events per connection per minute; a shard
reconnects if this cap would be exceeded. A fatal shard error stops every shard.
Call `await app.shutdown()` to stop active shards and cancel queued starts.

Gateway and REST each accept an explicit token or use `BOT_TOKEN`. Disable the
application's Interactions Endpoint URL to receive interactions via the Gateway.
Run one Gateway manager per bot token; coordination between processes is external.

Remove previous `rateLimitsFeature()` selections and move their options into
`createClient({ features, rest: { maxRetries, offsetMs } })`. The manual Gateway `shard` option is
replaced by automatic discovery and management.

Existing integrations can pass typed Gateway interactions to
`app.router.handle(interaction)`. See Discord's [Gateway documentation](https://docs.discord.com/developers/events/gateway).

## Bundle boundaries

Root named imports are tree-shakeable. Individual entry points are also available:

```ts
import { createCommand } from "discord0/commands";
import { clientFeatures, createClient } from "discord0/core";
import { createCommandLoader } from "discord0/commands/loading";
import { syncCommands } from "discord0/commands/sync";
import { tasksFeature } from "discord0/features/tasks";
import { createTask } from "discord0/tasks";
```

The `features/*` entry points cover the eight optional runtime features, such as
`interactions`, `commands`, and `http`. Import the feature factories you select;
a central string/boolean registry would keep every implementation reachable.
Bundle tests verify core REST with rate limiting, HTTP commands, tasks, modal-only
routing, and Gateway selections. In particular, HTTP does not pull in filesystem
loading, Gateway, tasks, the Bun listener, or unselected handler implementations.
This follows the [explicit feature model used by TanStack Table](https://tanstack.com/table/latest/docs/guide/features).

## Migrating from the previous client

`new Client(options)` is replaced by `createClient({ features })`; `Client` is now
a type parameterized by the selection. Move configuration into the relevant feature
factory. There is no implicit full preset or combined `login()` operation.

| Previous API                          | Progressive API                                                        |
| ------------------------------------- | ---------------------------------------------------------------------- |
| Constructor `commands` option         | `commandsFeature({ commands })`                                        |
| Constructor `tasks` option            | `tasksFeature({ tasks })`                                              |
| `app.router.command(...)`             | `app.register(...)` with commands selected                             |
| `app.router.component(...)`           | `app.component(...)` with components selected                          |
| `app.router.modal(...)`               | `app.modal(...)` with modals selected                                  |
| `login({ commands })`                 | Use the standalone `createCommandLoader(register)` utility             |
| Automatic sync/start during `login()` | Call `syncCommands(rest, commands)`, `startServer()`, or `startGateway()` |
| Always-present APIs                   | Core REST and only the selected optional feature APIs                  |

For the previous feature-based client:

| Previous API | Current API |
| ------------ | ----------- |
| `features: [interactionsFeature(), commandsFeature()]` | `features: { interactions: interactionsFeature(), commands: commandsFeature() }` |
| `restFeature(options)` | Move options to `createClient({ features, rest: options })` |
| `autocompleteFeature()` | Remove it; commands include autocomplete routing |
| `commandLoadingFeature()` and `app.loadCommands(source)` | `createCommandLoader(command => app.register(command))(source)` |
| `commandSyncFeature(options)` and `app.syncCommands()` | `syncCommands(app.rest, commands, options)` |
| `app.features` as an array of names | A frozen object preserving the selection's aliases and definitions |

`createCommand`, `createTask`, typed REST payloads, and response helpers remain
available. Replace older `SlashCommand`/`defineCommand` builders with
`createCommand({...}).options([...]).handler(({ ctx, input }) => ...)`.

## Development and layout

```sh
bun install --frozen-lockfile
bun run typecheck
bun test
bun run examples/http.ts
```

The source remains split into single-purpose files under `client`, `features`,
`commands`, `tasks`, `interactions/contexts`, `http`, `gateway`, `rest/rate-limits`,
`components`, `utils`, and `validation`. `features/contracts` contains dependency
API descriptors; `src/index.ts` defines public exports. Regenerate
`src/generated/discord-api.d.ts` with `bun run --cwd packages/discord0 schema`.
