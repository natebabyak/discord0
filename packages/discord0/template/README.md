# Discord application

A serverless Discord0 starter with `/ping`, a signed HTTP interaction endpoint,
and a separate command deployment script. No persistent listener or Gateway runs.

## Setup

```sh
bun install
cp .env.example .env
# Fill in BOT_TOKEN and APPLICATION_ID; optionally set GUILD_ID.
bun run typecheck
bun run sync
```

Bun loads `.env` for the sync script. Sync bulk-replaces the command definitions
in the global scope, or the development guild when `GUILD_ID` is set. Run it when
command definitions change, separately from interaction requests.

## Deploy

Use `src/index.ts` as your serverless entry point. It exports a worker-style
`fetch(request, env, execution)` method using Web `Request` and `Response` objects.
Configure your host's bundler to resolve TypeScript and the `discord0` package.
Add the deployment configuration required by your chosen host; this starter does
not select a provider or install a deployment CLI.

Set `PUBLIC_KEY` in the host's environment bindings to your application's Discord
public key. Set `BOT_TOKEN` as a secret binding if handlers need bot-authenticated
REST calls. Interaction replies use the interaction token. `.env` is local setup
only; it is not deployed as host bindings.

The host adapter must pass a current invocation's `waitUntil` hook. This keeps
handlers alive after an automatic deferred response. For a host with a different
invocation API, adapt the exported entry point and forward its lifetime hook to
`createInteractionHandler`. Do not capture an earlier invocation's context.

After deployment, set the Discord application's Interactions Endpoint URL to
`https://YOUR-HOST/interactions`. Install the application with application command
access, then try `/ping`. The endpoint also responds to Discord's signed PING
verification request. For local testing, use your provider's emulator and an HTTPS
tunnel to `/interactions`.

## Edit

- Add commands to `src/commands/` and explicitly export them in its `index.ts`.
- Select additional routing features in `src/app.ts` when needed.
- Sync command definitions again after changing their public shape.

The entry point creates an application per invocation. Rate limits are local to
that client; coordinate bot REST traffic externally across concurrent invocations.
Keep durable state in your host's storage. Scheduled tasks can be added with
Discord0's task APIs and invoked by an external scheduler.

Generate this starter with `bunx discord0 create` in an empty directory, or
`bunx discord0 create my-app` to create a new directory. The generated project
depends on the matching published version of Discord0. For development before
publishing, replace that dependency with a `file:` path to your checkout.
