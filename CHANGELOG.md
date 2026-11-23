# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - Unreleased

First public release of discord0: a Hono-style Discord interactions router for
serverless hosts, plus the `discord0` CLI (`init`, `dev`, `deploy`, `sync`,
`task`, `test`).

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
  `npx discord0 init my-bot` (default Cloudflare) or `--adapter <name>`.
- **Scheduled tasks.** `app.task(name, cron, handler)` (or a config object with
  `timezone`). `discord0 deploy` writes each task into the host scheduler
  (Cloudflare Cron Triggers, Vercel Cron Jobs, Netlify scheduled functions, or
  EventBridge Scheduler on AWS). Node.js and Bun run tasks in process. Run one
  locally with `discord0 task <name>`.
- **Outside-API webhooks.** `app.webhook(path, options, handler)` accepts
  requests from other services (for example GitHub or Stripe). Optional
  `verify` (including `verifyHmac`) checks the request. `discord0 deploy`
  routes each path on every host. Use `c.send` / `c.waitUntil` from the handler
  without a public REST client.
- **Discord HTTP webhook events.** `app.event(type, handler)` handles events
  such as `APPLICATION_AUTHORIZED` over signed HTTP at `/events` (override with
  `eventsPath`). `discord0 deploy` prints the Webhook Events URL next to the
  Interactions endpoint.
- **Zero-config deploy wiring.** With no extra app config, `discord0 deploy`
  bundles the app, uploads with the provider CLI (or builds a self-hosted
  server), registers host schedules for tasks, routes webhook paths, and prints
  the Interactions and Events URLs. Command sync after deploy uses the local
  `.env` token; host secrets are set with the provider.
- **Testing helpers.** `discord0/testing` (`createTestClient`) drives an app the
  way Discord would: signed requests or `dispatch`, typed payloads, recorded
  replies / deferrals / follow-ups, a fake REST backend, and `client.runTask()`.
  It is a separate entry point so deploy bundles leave it out. The starter ships
  a `/ping` test run with `npm test` (`discord0 test`).
- **Localization and entitlements.** Command configs accept typed
  `name_localizations` / `description_localizations`. Interaction contexts
  expose `c.locale`, `c.guildLocale`, `c.entitlements`, `c.hasEntitlement`, and
  `c.requireEntitlement`.
- **Error and lifecycle hooks.** Replaceable fallback messages
  (`messages.error` / `unavailable` / `noResponse`), plus `beforeHandle`,
  `afterHandle`, and `onError` on the main app.
- **Pluggable rate-limit store.** Pass `rateLimitStore` to coordinate Discord's
  global and per-route buckets across isolates. `MemoryRateLimitStore` is the
  in-process default; see `examples/rate-limit-store` for Redis / Durable Object
  shapes.
- **Minified deploy bundles.** Adapter builds minify output and emit linked
  sourcemaps.
- **CLI and starter.** `npx discord0 init` copies a starter (no install). From a
  published package the starter depends on matching registry versions; from this
  monorepo checkout it uses `file:` paths into the local packages. User-facing
  commands use `npx` (the binary runs the TypeScript CLI on Bun).

- **Error codes.** Every error discord0 throws or logs is a `Discord0Error`
  with a stable `code` (such as `DUPLICATE_COMMAND`), plus `detail`, `why`,
  `fix`, and `docs`. The message has the same parts:
  `[CODE] what went wrong`, then `Why:`, `Fix:`, and `Docs:` lines. Fixes are
  specific where they can be: an invalid name comes with a valid one to use,
  and an unknown task or test command lists the valid names. The codes are
  documented in `ERRORS.md`, which ships in the package, and in the docs
  site's error reference, both generated from `src/errors.ts`.
  `ValidationError` and `InteractionAlreadyRepliedError` extend
  `Discord0Error`. Errors that were `TypeError` or `RangeError` are now
  `Discord0Error`.
- **Clearer Discord API errors.** `DiscordAPIError` is exported. Its message
  lists the fields Discord rejected, names the request (with webhook and
  interaction tokens redacted), and suggests a fix for common codes, such as
  10062, 50001, and 50035. The new `discordMessage`, `request`, and `hint`
  properties hold each part.
- **Structured runtime logs.** Handler, event, and webhook failures are logged
  as `[HANDLER_FAILED] The handler for /ping threw`, followed by the original
  error.
- **Agent support.** The package ships `skills/discord0/SKILL.md`, a primer for
  coding agents. New projects include an `AGENTS.md` that points to it. The
  docs site generates `llms.txt` and `llms-full.txt`, and has an AI agents
  guide.

### Runtime requirements

- Node.js 22+ (or Bun 1.4.4+) to run the CLI and generated projects. The
  `discord0` launcher installs a pinned Bun when started from Node.js.
- A Discord application with `DISCORD_PUBLIC_KEY` and `DISCORD_BOT_TOKEN`. Local
  `dev` / `sync` also use optional `APPLICATION_ID` and `DISCORD_GUILD_ID`.

### Known limitations

- The REST client is **internal only**. It is not a public export. Handlers send
  messages through interaction context methods, `c.send` on tasks / webhooks /
  events, and the testing fake — not a documented REST SDK.
- Rate limiting is **per process / isolate** unless you pass a shared
  `rateLimitStore`. On serverless hosts with many cold isolates sharing one bot
  token, omit that store and concurrent instances can exhaust the global budget
  together.
- **No Gateway (WebSocket) events.** Only HTTP interactions and Discord webhook
  events over HTTP are supported.
- Deferred work is bounded by Discord's 15-minute interaction token **and** each
  host's `waitUntil` / function timeout (documented per adapter). A handler that
  works under `discord0 dev` can still hit the host limit in production.
- Scheduled-task time zones: Cloudflare, Vercel, and Netlify are UTC-only;
  deploying a non-UTC `timezone` there fails.
- Host credentials for production (`DISCORD_PUBLIC_KEY`, `DISCORD_BOT_TOKEN`)
  must be set with the provider; `discord0 deploy` does not upload `.env`.

[0.1.0]: https://github.com/natebabyak/discord0/releases/tag/v0.1.0
