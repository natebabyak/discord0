The first alpha pre-release of discord0. APIs can change between alpha releases
without notice.

discord0 is the Discord application framework that scales to zero: a router
for Discord HTTP interactions on serverless hosts, plus the `discord0` CLI (`init`, `dev`, `deploy`, `sync`, `task`, and
`test`). Create a project with `npx discord0 init my-bot`.

### Added

- **Interactions router.** Register slash commands, components (custom ID
  templates), modal submits, and autocomplete with `app.command`,
  `app.component`, `app.modal`, and `app.autocomplete`. Mount a feature as a
  sub-app with `app.route()` so its commands become subcommands (or join at the
  top level). User and message context menus are supported.
- **Deferred replies.** When a handler has not responded after the configured
  delay (default 2s, or a lower host default on cold-start-heavy adapters), the
  app sends a deferred response and finishes through the host's `waitUntil`.
  Handlers can also call `c.defer()`, then `c.reply()`, `c.editReply()`, and
  `c.followUp()`.
- **Six adapters.** Cloudflare Workers, Vercel Functions, Netlify Functions,
  AWS Lambda (Function URL), a Node.js server, and a Bun server. Pick one with
  `discord0 init --adapter <name>`, or from the prompt `init` shows on a
  terminal. The default is Cloudflare.
- **Scheduled tasks.** `app.task(name, cron, handler)` (or a config object with
  `timezone`). `discord0 deploy` writes each task into the host scheduler
  (Cloudflare Cron Triggers, Vercel Cron Jobs, Netlify scheduled functions, or
  EventBridge Scheduler on AWS). Node.js and Bun run tasks in process. Run one
  locally with `discord0 task <name>`.
- **Outside-API webhooks.** `app.webhook(path, options, handler)` accepts
  requests from other services (for example GitHub or Stripe). Optional
  `verify` (including `verifyHmac`) checks the request. `discord0 deploy`
  routes each path on every host. Handlers post with `c.send` and run background
  work with `c.waitUntil`, with no REST client to set up.
- **Discord HTTP webhook events.** `app.event(type, handler)` handles events
  such as `APPLICATION_AUTHORIZED` over signed HTTP at `/events` (override with
  `eventsPath`). `discord0 deploy` prints the Webhook Events URL next to the
  Interactions endpoint.
- **Zero-config deploy wiring.** With no extra app config, `discord0 deploy`
  bundles the app, uploads with the provider CLI (or builds a self-hosted
  server), registers host schedules for tasks, routes webhook paths, and prints
  the Interactions and Events URLs. Command sync after deploy uses the local
  `.env` token. Set host secrets with the provider.
- **Testing helpers.** `discord0/testing` (`createTestClient`) drives an app the
  way Discord would: signed requests or `dispatch`, typed payloads, recorded
  replies, deferrals, and follow-ups, a fake REST backend, and `client.runTask()`.
  It is a separate entry point so deploy bundles leave it out. The starter ships
  a `/ping` test run with `npm test` (`discord0 test`).
- **Localization and entitlements.** Command configs accept typed
  `name_localizations` and `description_localizations`. Interaction contexts
  expose `c.locale`, `c.guildLocale`, `c.entitlements`, `c.hasEntitlement`, and
  `c.requireEntitlement`.
- **Error and lifecycle hooks.** Replaceable fallback messages
  (`messages.error`, `messages.unavailable`, and `messages.noResponse`), plus `beforeHandle`,
  `afterHandle`, and `onError` on the main app.
- **Pluggable rate-limit store.** Pass `rateLimitStore` to coordinate Discord's
  global and per-route buckets across isolates. `MemoryRateLimitStore` is the
  in-process default; `examples/rate-limit-store` has Upstash Redis and Durable
  Object stores.
- **Minified deploy bundles.** Adapter builds minify output and emit linked
  sourcemaps.
- **CLI and starter.** `npx discord0 init` copies a starter without installing it. From a
  published package the starter depends on matching registry versions; from this
  monorepo checkout it uses `file:` paths into the local packages. User-facing
  commands use `npx` (the binary runs the TypeScript CLI on Bun).

### Runtime requirements

- Node.js 22+ (or Bun 1.4.4+) to run the CLI and generated projects. From
  Node.js, the `discord0` launcher runs the CLI on the Bun binary that installs
  with it as an optional `@oven/bun-*` dependency.
- A Discord application with `DISCORD_PUBLIC_KEY` and `DISCORD_BOT_TOKEN`. Local
  `dev` and `sync` also read the optional `APPLICATION_ID` and
  `DISCORD_GUILD_ID`.

### Known limitations

- The REST client is internal. It is not a public export. Handlers send
  messages through interaction context methods, and through `c.send` in tasks,
  webhooks, and events.
- Rate limits are tracked per process or isolate unless you pass a shared
  `rateLimitStore`. Without one, many serverless isolates that share a bot token
  can exhaust Discord's global limit together.
- No Gateway (WebSocket) events. Only HTTP interactions and Discord webhook
  events over HTTP are supported.
- Deferred work is bounded by Discord's 15-minute interaction token and by each
  host's `waitUntil` or function timeout (documented per adapter). A handler that
  works under `discord0 dev` can still hit the host limit in production.
- Scheduled-task time zones: Cloudflare, Vercel, and Netlify schedule in UTC
  only. Deploying a task with a non-UTC `timezone` there fails.
- Host credentials for production (`DISCORD_PUBLIC_KEY`, `DISCORD_BOT_TOKEN`)
  must be set with the provider. `discord0 deploy` does not upload `.env`.
