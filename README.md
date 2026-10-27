# Discord0

A Bun Discord application framework built around `createCommand` and `createTask`.
HTTP interactions can scale to zero; an optional Gateway connection supports persistent bots.

## Development

```sh
bun install --frozen-lockfile
bun run typecheck
bun test
```

## Source organization

The package source is grouped by responsibility. Factories, builders, context
classes, errors, and parsers live in separate files; `src/index.ts` defines the
public exports.

```text
packages/discord0/src/
├── client/                 # Client lifecycle and configuration
├── commands/               # Builders, input parsing, discovery, and sync
├── components/             # Component payload factories
├── gateway/                # Sessions, connections, heartbeats, and decoding
├── generated/              # Discord OpenAPI declarations
├── http/                   # Request handling, signatures, parsing, and serving
├── interactions/           # Routing and handler execution
│   └── contexts/           # One context class per interaction type
├── rest/                   # Typed REST client and transport
│   └── rate-limits/        # Request scheduling and retry timing
├── tasks/                  # Task builder, factory, and registry
├── utils/                  # Shared cancellation and timing helpers
├── validation/             # Standard Schema validation and errors
└── index.ts
```

## Running the HTTP example

Set environment variables in `.env` to run the [HTTP example](examples/http.ts):

```dotenv
BOT_TOKEN=your_bot_token
PUBLIC_KEY=your_application_public_key
# Optional: otherwise command sync fetches the current application ID.
APPLICATION_ID=your_application_id
```

```sh
bun run examples/http.ts
```

Configure your application's Interactions Endpoint URL to point to the public HTTPS
URL for `/interactions`. The local Bun server listens on port 3000 by default.
The old `DISCORD_TOKEN`, `DISCORD_PUBLIC_KEY`, and `DISCORD_APPLICATION_ID`
environment variables are also accepted.

## Commands

```ts
import { ApplicationCommandOptionType, Client, createCommand } from "discord0";

const choose = createCommand({
  name: "choose",
  description: "Choose a move",
})
  .options([
    {
      type: ApplicationCommandOptionType.String,
      name: "move",
      description: "Your move",
      required: true,
      choices: [
        { name: "Rock", value: "rock" },
        { name: "Paper", value: "paper" },
        { name: "Scissors", value: "scissors" },
      ],
    },
  ])
  .handler(async ({ ctx, input }) => {
    // input.move is "rock" | "paper" | "scissors".
    await ctx.reply(`You chose ${input.move}.`);
  });

const app = new Client({ commands: [choose] });
await app.login();
```

Optional options infer optional properties. Subcommands and groups infer nested
objects, such as `input.admin?.ban?.user`. User, role, channel, mentionable, and
attachment options contain IDs; resolved entities are available on
`ctx.interaction.data.resolved`.

Use `.validator(schema)` with a Standard Schema v1 validator to validate and
transform the options object before the handler runs. Both synchronous and
asynchronous validators are supported; `input` infers the schema's output.

For file discovery, export command definitions from your command modules and use
`await app.login({ commands: "src/commands/**/*.ts" })`. Files, directories, and
Bun globs are supported. Default/named exports of the same definition are deduplicated.
Command synchronization bulk-replaces the registered scope, so run it during
deployment. Use `app.syncCommands({ guildId })` for a development guild or
`login({ sync: false })` to serve definitions already deployed.

Context menus use the same factory and infer the corresponding interaction:

```ts
createCommand({ name: "Inspect user", type: 2 }).handler(async ({ ctx }) => {
  const { target_id, resolved } = ctx.interaction.data;
  await ctx.reply(resolved.users[target_id]?.username ?? "Unknown user");
});
```

## Interaction responses

Contexts provide `reply`, `replyEphemeral`, `defer`, `editReply`, `getReply`,
`deleteReply`, and `followUp`. Commands and components can `showModal(createModal(...))`.
Register exact component and modal IDs with `app.router.component(id, handler)` and
`app.router.modal(id, handler)`. Components support `update` and `deferUpdate`;
modal submissions support those methods when opened from a message.
`ctx.text(id)` reads modal text inputs from action rows or labels. Other modal
fields remain available through the official interaction data types.

Use a command's `.autocomplete(async (ctx) => { await ctx.choices([...]); })`
to return up to 25 string or numeric suggestions. Unhandled autocomplete requests
return an empty list.

HTTP responses are returned inline with status 200 after verifying Ed25519
signatures against the raw request bytes. Requests also receive timestamp freshness,
body size, and interaction envelope checks. Slow handlers automatically defer after
two seconds, and a later `ctx.reply(...)` edits the deferred original message.
Automatic deferrals are ephemeral by default; configure `autoDeferEphemeral` and
`autoDeferAfterMs` on the client. Explicit `ctx.defer(false)` creates a public
deferred reply. Its privacy cannot change afterward.

For serverless hosts, mount `app.fetch` and provide your host's lifecycle hook with
`server: { waitUntil: (completion) => host.waitUntil(completion) }`. Alternatively,
`createInteractionHandler(app.router, { publicKey, waitUntil })` builds a request
handler for a request-specific host context. Deferred processing requires the host
to keep the completion promise alive after sending the initial response.

See Discord's [interaction response documentation](https://docs.discord.com/developers/interactions/receiving-and-responding)
for initial response deadlines and interaction token lifetime.

## Typed REST

```ts
import { createREST, DiscordAPIError } from "discord0";

const rest = createREST({ token: process.env.BOT_TOKEN });
try {
  const { data } = await rest.POST("/channels/{channel_id}/messages", {
    params: { path: { channel_id: "123456789012345678" } },
    body: { content: "Hello!" },
  });
  console.log(data?.id);
} catch (error) {
  if (error instanceof DiscordAPIError) {
    console.error(error.status, error.code, error.message, error.errors);
  }
}
```

`GET`, `POST`, `PUT`, `PATCH`, and `DELETE` infer valid routes, path/query parameters,
request bodies, and response types from the generated Discord v10 OpenAPI schema.
Pass `signal` to cancel requests, including queued requests. File uploads use
openapi-fetch's per-request `bodySerializer` returning a `FormData` containing
`payload_json` and `files[n]` fields. HTTP 204 responses return no data.

The REST transport queues routes, learns shared rate limit buckets, isolates major
resource IDs, respects reset headers and global limits, and retries HTTP 429 with
Discord's `retry_after`/`Retry-After`. Configure `maxRetries` and `offsetMs` when
creating the client. Other failures propagate without automatically replaying
potentially non-idempotent operations. Bot credentials are omitted from interaction
and webhook token routes. State is per REST instance and in memory; reuse one
client per process. Multiple workers using the same token require external rate
limit coordination.

Regenerate the schema with `bun run --cwd packages/discord0 schema`.
See Discord's [rate limit documentation](https://docs.discord.com/developers/topics/rate-limits).

## Tasks

```ts
import { Client, createTask } from "discord0";

const digest = createTask({
  expression: "0 9 * * *",
  timezone: "America/Toronto",
}).handler(async ({ ctx }) => {
  // Use ctx.rest for typed Discord API calls.
  console.log("Build the daily digest");
});

const app = new Client({ tasks: { digest } });
// Invoke this from an authenticated scheduler or job worker.
await app.runTask("digest");
```

Task definitions retain their five-field cron expression and IANA timezone for the
scheduler. Discord0 does not start a cron timer: the external scheduler chooses when
to invoke `runTask`. Add `.validator(schema)` to accept a payload; the handler
receives validated schema output as `input`. Tasks without a validator only accept
undefined input. Task failures propagate to the invoking worker.

## Gateway

Use `await app.login({ startGateway: true })` for Gateway interactions instead of
starting the HTTP server. Remove the application's Interactions Endpoint URL to
receive interactions over the Gateway. `gateway: { intents, shard, onDispatch,
onError }` configures one connection. It waits for READY, checks heartbeat ACKs,
resumes sessions, reconnects, observes identify/session limits, and stops on fatal
close codes. Call `await app.shutdown()` to close the connection or Bun server.
For multiple shards, coordinate identify concurrency and token limits across workers.

Existing Gateway integrations can also pass typed events directly to
`app.router.handle(interaction)`. See Discord's [Gateway documentation](https://docs.discord.com/developers/events/gateway).

## Migrating from the legacy API

The legacy implementation and its handwritten Discord types have been removed.
Replace `SlashCommand`/`defineCommand` with
`createCommand({...}).options([...]).handler(({ ctx, input }) => ...)`, and use
`createTask({...}).validator(schema).handler(...)` for jobs. Replace arbitrary
`REST.get<T>(path)` calls with `createREST().GET(schemaPath, { params })` so the
endpoint determines the response type. HTTP is the default login transport;
Gateway mode is explicit. Pass embed and component payloads using the exported
schema types and Discord enums.
