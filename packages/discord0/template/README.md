# Discord application

A serverless Discord0 starter with `/ping`, a signed HTTP interaction endpoint,
and one bot entry point in `src/index.ts`.

## Setup

```sh
bun install
cp .env.example .env
# Fill in DISCORD_PUBLIC_KEY, DISCORD_BOT_TOKEN and APPLICATION_ID.
bun run typecheck
bun run sync --global
bun dev
```

The package CLI loads credentials from `.env` for command sync. Choose exactly
one scope: `bun run sync --global` or `bun run sync --guild YOUR_SERVER_ID`.
The CLI ignores `GUILD_ID` and `DISCORD_GUILD_ID`. Sync bulk-replaces the command
definitions in the selected scope, deleting definitions removed from the app.
Run it when command definitions change, separately from interaction requests.

`bun dev` starts the signed interaction endpoint at
`http://127.0.0.1:3000/interactions` with hot reload. Set `PORT` to use another
port. Expose it through an HTTPS tunnel and set the Discord application's
Interactions Endpoint URL to the tunnel's `/interactions` URL, then try `/ping`.
Bun loads credentials from `.env` automatically. The `dev` and `sync` scripts run
`discord0 dev src/index.ts` and `discord0 sync src/index.ts --global`. The package owns
the development server and sync tooling; no extra app files are needed. Sync
uses the exported `app` and its registered commands.

## Deploy

The entry point exports `app = createApp({ botToken, commands })`. Import `app`
in your host adapter and forward Web requests to `app.fetch(request, execution)`.
The optional `execution` argument supplies the current invocation's `waitUntil`
hook, keeping deferred command work alive after the response. Forward each
invocation's own hook; do not capture an earlier invocation's context.

Configure your host's bundler to resolve TypeScript and `discord0`. Expose
`DISCORD_PUBLIC_KEY` and `DISCORD_BOT_TOKEN` through the host's environment.
For hosts with bindings instead of `process.env`, pass `publicKey` and `botToken`
to `createApp` from the adapter. The public key is required for signature
verification; the bot token authenticates outgoing bot REST calls and command sync.
Interaction replies use the interaction token. Local `.env` files are not deployed.

This starter does not select a hosting provider or install a deployment CLI.
Configure the host to invoke the adapter; a named `app` export alone is not a
universal deployment format. For a Fetch-compatible host the adapter calls:

```ts
return app.fetch(request, {
  waitUntil: completion => execution.waitUntil(completion),
});
```

After deployment, set the Discord application's Interactions Endpoint URL to
`https://YOUR-HOST/interactions`. Install the application with application command
access, then try `/ping`. The endpoint also responds to Discord's signed PING
verification request. Local development serves the same app.

## Edit

- Add commands to `src/commands/` and explicitly export them in its `index.ts`.
- Configure the bot in `src/index.ts`. Use `createClient` for custom feature composition.
- Sync command definitions again after changing their public shape.

The exported app shares a client and rate limiter within its running instance.
Coordinate bot REST traffic externally across multiple instances.
Keep durable state in your host's storage. Scheduled tasks can be added with
Discord0's task APIs and invoked by an external scheduler.

Generate this starter with `bunx discord0 create` in an empty directory, or
`bunx discord0 create my-app` to create a new directory. The generated project
depends on the matching published version of Discord0. For development before
publishing, replace that dependency with a `file:` path to your checkout.
