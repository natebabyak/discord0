# Ping example

A serverless `/ping` command that replies with `Pong!`, using the local `discord0`
workspace package. It includes a signed Fetch endpoint, invocation-scoped
`waitUntil`, and command sync as a separate deployment step. Bot creation and
the HTTP handler live together in `src/index.ts`; the package CLI handles
local serving and syncing without extra entry files.

From the repository root:

```sh
bun install
cd apps/ping
cp .env.example .env
# Fill in DISCORD_PUBLIC_KEY, DISCORD_BOT_TOKEN and DISCORD_APPLICATION_ID.
bun run typecheck
bun run sync --global
bun dev
```

Use `bun run sync --guild YOUR_SERVER_ID` to register commands in a development
server. Every sync requires `--global` or `--guild <id>`; guild environment
variables do not select the scope. Sync bulk-replaces the selected scope,
deleting definitions removed from the app.

After setup, `bun dev` and `bun run sync --global` also work from the repository root. Dev starts
`http://127.0.0.1:3000/interactions` with hot reload; set `PORT` to change the port.
Expose that endpoint through an HTTPS tunnel and set Discord's Interactions
Endpoint URL to the tunnel's `/interactions` URL to use `/ping` locally.

The entry point exports `app = createApp({ botToken, commands })`. A production
host adapter imports `app` and forwards requests to `app.fetch(request, execution)`,
passing the current invocation's `waitUntil` hook. Configure `DISCORD_PUBLIC_KEY`
and `DISCORD_BOT_TOKEN` in the host environment, then set Discord's Interactions
Endpoint URL to `https://YOUR-HOST/interactions`. See the starter guide for hosts
that expose credentials as bindings rather than `process.env`.

The host owns production serving and deployment configuration. Keep this
example's `discord0` dependency as `workspace:*` to use framework changes directly.
See the [starter guide](../../packages/discord0/template/README.md) for details.
