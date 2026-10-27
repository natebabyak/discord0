# Discord0

A progressive Discord framework for Bun. Pass the features your application uses
to `createClient`; the returned type exposes their APIs, and unused implementations
can be removed by your bundler. Commands and jobs use `createCommand` and `createTask`.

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
import { createClient, rateLimitsFeature, restFeature } from "discord0";

const app = createClient({
  features: [
    rateLimitsFeature(),
    restFeature({ token: process.env.BOT_TOKEN }),
  ],
});

await app.rest.GET("/users/@me");
// app.runTask, app.fetch, and app.startGateway are not part of this type.
```

An empty selection has only `features` and `shutdown()`:

```ts
const app = createClient({ features: [] });
```

Arrays and objects are supported. Use `clientFeatures` to preserve inference when
sharing a selection, and `Client<typeof features>` when naming its client type:

```ts
import {
  type Client,
  clientFeatures,
  createClient,
  createTask,
  rateLimitsFeature,
  restFeature,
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
  rest: restFeature(),
  rateLimits: rateLimitsFeature(),
  jobs: tasksFeature({ tasks: { digest } }),
});
type App = Client<typeof features>;
const app: App = createClient({ features });
await app.runTask("digest");
```

Object keys can be aliases; a feature's `name` identifies it. Dependencies must
also be selected. TypeScript checks required and optional dependency contracts and
conflicting transports. Initialization follows dependency order, independently of
array/object order. Runtime checks reject missing dependencies, duplicate names,
cycles, and colliding APIs before they can silently overwrite another API.

Use literal selections or `clientFeatures(...)` for precise inference. Widened
collections such as `AnyFeature[]` expose only the core type because their contents
cannot be guaranteed statically. Features use explicit types without global
interface augmentation.

## Built-in features

The dependency column lists direct requirements; their requirements must also be
selected. Nothing starts a socket, syncs commands, or schedules jobs automatically.

| Feature                         | Adds                                                 | Requires                     |
| ------------------------------- | ---------------------------------------------------- | ---------------------------- |
| `restFeature(options)`          | `rest` with typed Discord v10 routes                 | None                         |
| `rateLimitsFeature(options)`    | `rateLimits`; REST uses it when selected             | None                         |
| `interactionsFeature(options)`  | `router.dispatch`, `router.handle`, `router.route`   | REST                         |
| `commandsFeature({ commands })` | `register`, `commands`, slash/context menu routing   | REST, interactions           |
| `commandLoadingFeature()`       | `loadCommands` for files, directories, and Bun globs | Commands                     |
| `commandSyncFeature(options)`   | `syncCommands`, `applicationId`                      | REST, commands               |
| `componentsFeature()`           | `component(id, handler)` and component routing       | REST, interactions           |
| `modalsFeature()`               | `modal(id, handler)` and modal submission routing    | REST, interactions           |
| `autocompleteFeature()`         | Autocomplete routing for command callbacks           | REST, interactions, commands |
| `httpFeature(options)`          | Signed HTTP `fetch` handler                          | Interactions                 |
| `serverFeature({ port })`       | `startServer()` for a Bun listener                   | HTTP                         |
| `gatewayFeature(options)`       | `startGateway()` with heartbeat/reconnect/resume     | REST, interactions           |
| `tasksFeature({ tasks })`       | `registerTask`, `runTask`, `tasks`                   | REST                         |

`httpFeature` and `gatewayFeature` are mutually exclusive. `shutdown()` stops the
resources started by selected features in reverse dependency order. Cleanup keeps
running when a hook fails and reports the failures together.

## Commands and HTTP

```ts
import {
  ApplicationCommandOptionType,
  commandsFeature,
  commandSyncFeature,
  createClient,
  createCommand,
  httpFeature,
  interactionsFeature,
  rateLimitsFeature,
  restFeature,
  serverFeature,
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
  features: [
    rateLimitsFeature(),
    restFeature(),
    interactionsFeature(),
    commandsFeature({ commands: [choose] }),
    commandSyncFeature(),
    httpFeature(),
    serverFeature({ port: 3000 }),
  ],
});

// Sync on deployment; subsequent interaction workers can omit the sync feature.
await app.syncCommands();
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

Add `commandLoadingFeature()` before calling
`await app.loadCommands("src/commands/**/*.ts")`. Default/named exports of the same
definition are deduplicated. Add `commandSyncFeature({ guildId })` to sync a guild,
or call `app.syncCommands({ guildId })`. Sync bulk-replaces that scope's definitions.
These modules can be omitted from deployed interaction workers that receive their
command definitions directly.

## Interaction handlers

Message contexts provide `reply`, `replyEphemeral`, `defer`, `editReply`, `getReply`,
`deleteReply`, and `followUp`. Commands and components can open a modal with
`showModal(createModal(...))`; select `modalsFeature()` to handle its submission.

With `componentsFeature()` or `modalsFeature()`, register exact IDs through
`app.component(id, handler)` or `app.modal(id, handler)`. Component contexts provide
`update` and `deferUpdate`. Modal submissions support those methods when opened
from a message, and `ctx.text(id)` reads action-row or label text inputs. Other
submitted fields remain available in the official interaction data types.

Add `autocompleteFeature()` to run a command's `.autocomplete(ctx =>
ctx.choices([...]))` callback. Without it, autocomplete receives an empty result.
Command, component, modal, and autocomplete handlers are separate implementation
modules, so selecting commands alone does not import the others.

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

Include `rateLimitsFeature({ maxRetries, offsetMs })` for queued requests, shared
bucket coordination, major-resource isolation, global limits, and bounded HTTP
429 retries. **`restFeature()` alone does not install rate limiting.** The standalone
`createREST(options)` convenience API continues to include it by default.

Limits are stored in memory per client; multiple workers using the same token need
external coordination. Other failures propagate without replaying potentially
non-idempotent operations. Bot credentials are omitted from interaction and webhook
token routes. File uploads use a per-request `bodySerializer` returning `FormData`
with `payload_json` and `files[n]` fields, including across rate limit retries.

See Discord's [rate limit documentation](https://docs.discord.com/developers/topics/rate-limits).

## Tasks and Gateway

`createTask` retains its five-field cron expression and IANA timezone. An external
scheduler invokes `app.runTask(name, payload)`; Discord0 does not start a cron timer.
Add `.validator(schema)` to accept a payload and infer its transformed handler
input. Without a validator, only undefined input is accepted. Task errors propagate
to the invoking worker. Task-only clients need REST and tasks, with no interaction
transport or command modules.

Select `gatewayFeature({ token, intents, shard, onDispatch, onError })` with REST and
interactions to use a persistent connection. Call `await app.startGateway()` and
`await app.shutdown()` explicitly. It waits for READY, checks heartbeat ACKs,
resumes sessions, reconnects, and stops on fatal close codes. Gateway and REST
features each accept an explicit token or use `BOT_TOKEN`. Disable the application's
Interactions Endpoint URL to receive interactions via the Gateway. Coordinate
identify concurrency and token limits when running multiple shards/workers.

Existing integrations can pass typed Gateway interactions to
`app.router.handle(interaction)`. See Discord's [Gateway documentation](https://docs.discord.com/developers/events/gateway).

## Custom features

```ts
import { createClient, defineFeature, restFeature } from "discord0";

const rest = restFeature();
const profile = defineFeature({
  name: "profile",
  requires: [rest],
  create: ({ rest, onShutdown }) => {
    onShutdown(() => {
      /* Release this feature's resources. */
    });
    return { getCurrentUser: () => rest.GET("/users/@me") };
  },
});

const app = createClient({ features: [rest, profile] });
await app.getCurrentUser();
```

Return a plain API object from synchronous `create`. Allocate state inside it so a
feature definition can be reused across clients. Methods, mutable values, and live
getters are forwarded to the selected client and its dependents. Use `onShutdown`
for cleanup and explicit API methods to start work. `optional` declares dependencies
that are used only when selected; `conflicts` declares incompatible feature names.
`featureContract<Name, API>(name)` creates a typed dependency descriptor without
importing an implementation.

## Bundle boundaries

Root named imports are tree-shakeable. Individual entry points are also available:

```ts
import { createCommand } from "discord0/commands";
import { clientFeatures, createClient, defineFeature } from "discord0/core";
import { restFeature } from "discord0/features/rest";
import { tasksFeature } from "discord0/features/tasks";
import { createTask } from "discord0/tasks";
```

The `features/*` entry points use kebab-case names, such as `rate-limits`,
`command-loading`, and `command-sync`. Import the feature factories you select;
a central string/boolean registry would keep every implementation reachable.
Bundle tests verify core-only, REST, rate limiting, HTTP commands, tasks, modal-only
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
| `login({ commands })`                 | Select command loading, then `loadCommands(...)`                       |
| Automatic sync/start during `login()` | Select and call `syncCommands()`, `startServer()`, or `startGateway()` |
| Always-present APIs                   | Only the selected feature APIs                                         |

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
