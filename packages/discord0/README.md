# discord0

A minimal Discord interactions router for serverless hosts, in the style of
[Hono](https://hono.dev). Register handlers on an app, export it, and serve
`app.fetch` from any host that speaks `Request`/`Response`.

```ts
import { Discord } from "discord0";

const app = new Discord();

app.command("ping", "Replies with Pong!", () => "Pong!");

export default app;
```

Discord0 handles signed HTTP interactions only. It has no Gateway connection,
WebSocket session, sharding, or long-running listener, and it never starts a
server or syncs commands when imported. The host owns serving, invocation
lifetime, and scaling.

## Get started

Install [Bun](https://bun.sh/docs/installation) 1.4.4 or newer, then:

```sh
bunx discord0 init my-bot          # --adapter vercel | netlify | aws (default: cloudflare)
cd my-bot
bun install
cp .env.example .env               # DISCORD_PUBLIC_KEY, DISCORD_BOT_TOKEN, APPLICATION_ID
                                   # DISCORD_GUILD_ID: your test server
bun dev                            # serve /interactions and sync commands to that server
bun run deploy                     # bundle, upload, and sync commands globally
```

`init` copies the [starter](template/README.md) into a new or empty directory.
It refuses to overwrite files and installs nothing.

## Commands

| Command                                                        | Does                                                           |
| -------------------------------------------------------------- | -------------------------------------------------------------- |
| `discord0 init [dir] [--adapter <name>]`                       | Creates a project that deploys with `@discord0/adapter-<name>` |
| `discord0 dev [entry] [--guild <id>] [--no-sync]`              | Serves `http://127.0.0.1:3000/interactions` with hot reload    |
| `discord0 sync [entry] [--scope global\|guild] [--guild <id>]` | Registers commands globally or with one server                 |
| `discord0 deploy [adapter] [entry] [...]`                      | Bundles, uploads with the provider CLI, then syncs commands    |

The entry point defaults to `src/index.ts` and must `export default` the app.
`dev` and command sync load `.env` and `.env.local` from the project.

### Configuration

`discord0.config.ts` in the project root sets defaults for every command.
Flags override it:

```ts
import { defineConfig } from "discord0/config";

export default defineConfig({
  entry: "src/index.ts", // default entry point
  adapter: "cloudflare", // used by `discord0 deploy` with no adapter
  guild: process.env.DISCORD_GUILD_ID, // your test server
  sync: {
    dev: "guild", // "guild" or false (default: "guild" when guild is set)
    deploy: "global", // "global", "guild", or false (default: "global")
  },
});
```

The config is evaluated with `.env` and `.env.local` loaded, so it can read
`process.env`. Real environment variables win over both files. An unset or
empty `guild` counts as no guild. `deploy` still keeps those files away from
the provider CLI.

**dev** restarts on file changes (`PORT` overrides the port). It syncs commands
to `guild` on start and again whenever their definitions change. `--guild <id>`
picks another server, and `--no-sync` or `sync.dev: false` turns it off.
Without a guild, nothing is synced. Expose the endpoint through an HTTPS tunnel
and set it as your application's Interactions Endpoint URL.

**sync** bulk-replaces the app's commands in one scope: `--scope global` (the
default) for every server, or `--scope guild` for the configured `guild`.
`--guild <id>` syncs to that server instead. Global changes can take a while
to show in Discord clients, so use guild scope while iterating.

**deploy** resolves `@discord0/adapter-<name>` from your project, bundles the app into
`.discord0/<adapter>`, generates provider configuration, and runs the provider's
official CLI through `bun x`. After a successful upload it prints
`Interactions endpoint: https://YOUR-HOST/interactions` and syncs commands in
the `sync.deploy` scope, globally by default.

| Option                    | Effect                                                                                                                    |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `--prod`                  | Production on Vercel and Netlify, the `prod` stage on AWS (default: preview/draft, `dev` stage). Workers are always live. |
| `--dry-run`               | Build only; no upload or sync                                                                                             |
| `--scope <global\|guild>` | Sync scope after the upload, overriding `sync.deploy`                                                                     |
| `--guild <id>`            | Sync commands to one server                                                                                               |
| `--no-sync`               | Skip command sync                                                                                                         |
| `-- <flags>`              | Pass the remaining flags to the provider CLI                                                                              |

Local `.env` files are never copied into or inlined in the bundle, and the
provider CLI does not see them. Configure `DISCORD_PUBLIC_KEY` and
`DISCORD_BOT_TOKEN` in the provider. See the
[starter guide](template/README.md#deploy) for per-provider setup.

## The app

```ts
const app = new Discord({
  token, // default: DISCORD_BOT_TOKEN
  publicKey, // default: DISCORD_PUBLIC_KEY, read on the first request
  path: "/interactions",
  autoDeferAfterMs: 2000, // must be below Discord's 3-second deadline
  autoDeferEphemeral: true,
  rest, // a DiscordREST client to share, or REST options
});
```

Every registration method returns the app, so calls chain. Handlers receive a
context `c`. **Return a string or message object to reply with it**, or respond
through the context with `c.reply`, `c.replyEphemeral`, `c.defer`, `c.editReply`,
`c.followUp`, `c.update`, or `c.showModal`. Handlers that are still running
after `autoDeferAfterMs` are deferred automatically; their reply then edits
the original message.

### Slash commands

```ts
app.command("ping", "Replies with Pong!", () => "Pong!");

app.command(
  {
    name: "roll",
    description: "Roll dice",
    options: [
      { type: 4, name: "sides", description: "Sides", required: true },
      { type: 5, name: "secret", description: "Only you can see it" },
    ],
  },
  (c) => {
    const roll = 1 + Math.floor(Math.random() * c.options.sides); // number
    return c.options.secret // boolean | undefined
      ? { content: `${roll}`, flags: 64 }
      : `${roll}`;
  },
);
```

`c.options` is typed from the definitions: required options are present,
choices keep their literal types, and subcommands nest. Options are validated
against the definitions before the handler runs; invalid input gets a generic
error reply and reaches `onError` as a `ValidationError`. Entity options contain
IDs; resolved entities are on `c.interaction.data.resolved`.

### Context menus and autocomplete

```ts
app.user("Profile", (c) => {
  const { resolved, target_id } = c.interaction.data;
  return `That is ${resolved.users[target_id]?.username}`;
});
app.message(
  "Quote",
  (c) =>
    `> ${c.interaction.data.resolved.messages[c.interaction.data.target_id]?.content}`,
);

app.autocomplete("search", (c) => [
  { name: `Search for ${c.focused?.value}`, value: String(c.focused?.value) },
]);
```

Autocomplete handlers return up to 25 choices, or call `c.choices()`. A missing
or failing handler answers with an empty list before the deadline.

### Components and modals

```ts
app.component("approve:{itemId}", (c) =>
  c.update(`Approved ${c.params.itemId}`),
);
app.component("cancel", (c) => c.update("Cancelled"));

app.modal(
  "feedback:{ticket}",
  (c) => `Thanks! ${c.params.ticket}: ${c.text("body")}`,
);
```

Custom IDs work like routes: `{name}` segments match one `:`-separated value
and arrive typed in `c.params`. IDs without parameters match exactly, and exact
IDs win over templates. Duplicate or overlapping templates throw when
registered. Component contexts add `c.values` (select menus) and
`c.deferUpdate()`; modal contexts add `c.text(id)`.

### Splitting an app

```ts
// admin.ts
export const admin = new Discord().command("ban", "Ban a member", (c) => "…");

// index.ts
app.route(admin);
```

`route` copies another app's handlers into this one, so features can live in
their own files. They use the parent app's REST client and options.

### Errors, dispatch, and REST

- `app.onError((error, interaction) => …)` reports handler errors. Users see a
  generic ephemeral message; the default logs with `console.error`.
- `app.dispatch(interaction)` routes an already verified interaction and returns
  `{ response, completion }`, which is handy in tests and custom transports.
- `app.fetch(request, { waitUntil })` verifies the Ed25519 signature, timestamp,
  body size, and payload shape. It is bound, so `{ fetch: app.fetch }` works.
  Pass the invocation's `waitUntil` so deferred work can finish.
- `app.commands` lists the definitions in registration order, as sent when syncing.
- `app.rest` is the typed REST client described [below](#rest-and-rate-limits).

## Deployment adapters

Each provider is its own package. `discord0 deploy` uses them for you; you can
also import them in an existing provider project:

| Package                                                 | Use                                                   |
| ------------------------------------------------------- | ----------------------------------------------------- |
| [`@discord0/adapter-cloudflare`](../adapter-cloudflare) | `export default cloudflare(app)` in a module Worker   |
| [`@discord0/adapter-vercel`](../adapter-vercel)         | `export default vercel(app)` in `api/interactions.ts` |
| [`@discord0/adapter-netlify`](../adapter-netlify)       | `export default netlify(app)` in a Netlify function   |
| [`@discord0/adapter-aws`](../adapter-aws)               | `export const handler = aws(app)` in a Lambda         |
| [`@discord0/adapter-node`](../adapter-node)             | `await serve(app)` on your own Node.js server         |
| [`@discord0/adapter-bun`](../adapter-bun)               | `await serve(app)` on your own Bun server             |

Everything is a named export: `import { cloudflare } from
"@discord0/adapter-cloudflare"`, like `import { Discord, createModal } from
"discord0"`. An adapter package exports a function named after its target,
`<name>(app) => providerHandler`, from its root, and a `DeployTarget` (from
`discord0/deploy`) as `target` from `/deploy`. The target describes the
bundle, generated files, provider CLI command, and how to find the deployed URL.
The self-hosted `node` and `bun` adapters have no `/deploy`: you run the
server process yourself, and `serve()` drains `waitUntil` work on shutdown.

## Reusable message components

Compose [Discord Components v2](https://docs.discord.com/developers/components/overview)
with plain-data factories from `discord0`. No app or
registration is needed to build messages.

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
// await c.reply(reviewMessage(item));
// await c.replyEphemeral(reviewMessage(item));
// await c.editReply(reviewMessage(item));
// await c.followUp(reviewMessage(item));
// Inside a component handler: await c.update(reviewMessage(item));

// Handles approve:123, approve:456, and so on. c.params.itemId is a string.
app.component(approve, async (c) => {
  const item = await loadItem(c.params.itemId);
  await c.update(reviewMessage(item));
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
row. Register interactive custom IDs using `app.component(id, handler)`.
Link and premium buttons do not invoke handlers. File and attachment media references require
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
  every matching ID. `c.params` has one typed `string` per parameter; exact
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
`c.editReply({ ...reviewMessage(item), content: null, embeds: [] })`.
Existing string replies and raw message payloads continue to work as before.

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

## Runtime requirements

The package publishes TypeScript source with no compiled distribution. Use a
runtime that loads TypeScript, such as Bun, or a bundler that transpiles
TypeScript in `node_modules`; `discord0 deploy` does this for you. Type
definitions require TypeScript 7. The library needs Fetch APIs, Web Streams, Web
Crypto with Ed25519, and `process.env` for the default credential lookup.
Deployments target Cloudflare Workers with `nodejs_compat` and Node.js 22 on
Vercel, Netlify, and AWS Lambda. Self-hosted servers need Node.js 22 or Bun
1.4.4.

Generated Discord API schema types are exported from `discord0/schema`.
