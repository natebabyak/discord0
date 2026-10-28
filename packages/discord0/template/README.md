# Discord0 app

## Setup

```sh
bun install
```

Copy `.env.example` to `.env` and set your application's `BOT_TOKEN` and
`PUBLIC_KEY`. `APPLICATION_ID` is optional; command sync can fetch it. Set
`GUILD_ID` to a development guild for testing. Leaving it empty syncs global
commands. Sync replaces all command definitions in the selected scope.

```sh
bun run sync
bun run dev
```

Set the application's Interactions Endpoint URL to your public HTTPS
`/interactions` endpoint. The local server uses `PORT` (default: 3000).
`bun run start` runs without the development watcher.

## Commands and features

Add command definitions under `src/commands/` and include them in
`src/commands/index.ts`. Run `bun run sync` after changing command definitions.
The deployment script keeps command-sync code separate from the HTTP app.

`src/app.ts` selects interactions, commands, HTTP, the Bun listener, and tasks
through a `features` object. Add or remove feature factories there; the client type
follows the selection. REST and rate limiting are part of every client; configure
REST through `createClient({ features, rest: { token, maxRetries, offsetMs } })`.
Autocomplete callbacks run as part of commands. Select components, modals, or
Gateway separately as needed; Gateway sharding is built in.

`src/sync.ts` uses a core-only client and the standalone `syncCommands` utility.
Filesystem loading is also a utility: `createCommandLoader(command =>
app.register(command))` creates a loader for files, directories, and Bun globs.

## Tasks

The example `digest` task declares a daily schedule in UTC. No cron timer starts
automatically. Configure an external scheduler to invoke:

```sh
bun run task digest
```

Add tasks under `src/tasks/` and register them in `src/app.ts`. Attach a Standard
Schema validator when a task or command needs validated/transformed input.

## Type checking

```sh
bun run typecheck
```

When the scaffolder runs from a private/unversioned Discord0 checkout, the
generated dependency points to that local package. Keep the checkout available,
or change the dependency before moving this app elsewhere.
