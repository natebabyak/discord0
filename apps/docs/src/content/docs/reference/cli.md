---
title: CLI
description: Every discord0 command and option.
---

The `discord0` CLI ships with the `discord0` package. Run it with `npx
discord0`, `pnpm exec discord0`, `yarn discord0`, or `bun x discord0`, or
through the starter's package scripts.

The CLI runs on Bun. Started by Bun 1.4.4 or newer, as with `bun dev`, it
runs there; otherwise it uses the Bun binary that installs with `discord0`, so
you don't need Bun yourself. With Yarn, the starter's `.yarnrc.yml` installs
into `node_modules`, since Bun doesn't read Plug'n'Play.

Settings in [`discord0.config.ts`](/guides/configuration/) apply when flags
don't override them.

## `init`

```sh
discord0 init [directory] [--adapter <name>]
```

Copies the starter into `directory`, or the current directory, which must be
new or empty. It doesn't install anything.

| Option             | Description                                                          |
| ------------------ | -------------------------------------------------------------------- |
| `--adapter <name>` | `cloudflare` (default), `vercel`, `netlify`, `aws`, `node`, or `bun` |

## `dev`

```sh
discord0 dev [entrypoint] [--guild <id>] [--no-sync] [--tunnel]
```

Serves the app at `http://127.0.0.1:3000/interactions` (set `PORT` to change
the port) with hot reload, loading `.env` and `.env.local`. See
[Local development](/start/local-development/).

| Option         | Description                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------------- |
| `--guild <id>` | Sync commands to this server on start and whenever they change. Default: `guild` from the config. |
| `--no-sync`    | Don't sync commands.                                                                              |
| `--tunnel`     | Start a Cloudflare Quick Tunnel and print the HTTPS `/interactions` URL for the Developer Portal. |

## `sync`

```sh
discord0 sync [entrypoint] [--scope <global|guild>] [--guild <id>]
```

Registers the app's commands with Discord, replacing the current set in that
scope. Loads `.env` and `.env.local` for `DISCORD_BOT_TOKEN` and the optional
`APPLICATION_ID`.

| Option                    | Description                                                            |
| ------------------------- | ---------------------------------------------------------------------- |
| `--scope <global\|guild>` | Every server (default), or the test server from `guild` in the config. |
| `--guild <id>`            | Sync to this server. Implies `--scope guild`.                          |

## `deploy`

```sh
discord0 deploy [adapter] [entrypoint] [options] [-- <provider flags>]
```

Bundles the entry point's default export with the adapter into
`.discord0/<adapter>`, writes each [scheduled task](/guides/scheduled-tasks/)
and [webhook route](/guides/webhooks/), and the
[events endpoint](/guides/events/) when the app handles webhook events, into the
host's config, uploads it with the provider's CLI, then syncs commands. It
prints each webhook URL and the Webhook Events URL next to the Interactions
endpoint. An adapter name loads `@discord0/adapter-<name>` instead
of the config's adapter. The `node` and `bun` adapters build a server to run
yourself instead of uploading. See [Deploy](/start/deploy/).

| Option                    | Description                                                                                                                      |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `--prod`                  | Production on Vercel and Netlify, the `prod` stage on AWS. Default: preview, draft, or the `dev` stage. No effect on Cloudflare. |
| `--dry-run`               | Build without uploading or syncing.                                                                                              |
| `--scope <global\|guild>` | Sync scope. Default: `sync.deploy` in the config, or `global`.                                                                   |
| `--guild <id>`            | Sync commands to one server instead of globally.                                                                                 |
| `--no-sync`               | Skip command sync.                                                                                                               |

Flags after `--` pass through to the provider's CLI unchanged.

## `task`

```sh
discord0 task <name> [entrypoint]
```

Runs one [scheduled task](/guides/scheduled-tasks/) once, now, loading `.env`
and `.env.local`. It exits with an error if the task throws.

## `test`

```sh
discord0 test [bun test options]
```

Runs `bun test` in the project on the Bun the CLI uses, so npm, pnpm, and Yarn
projects need no Bun of their own. Options pass through to `bun test`. See
[Testing](/guides/testing/).

## Environment variables

| Variable             | Used by                             | Description                                        |
| -------------------- | ----------------------------------- | -------------------------------------------------- |
| `DISCORD_PUBLIC_KEY` | The app                             | Verifies that requests come from Discord.          |
| `DISCORD_BOT_TOKEN`  | The app, `sync`, `dev`, `deploy`    | Sends replies and syncs commands.                  |
| `APPLICATION_ID`     | `sync`, `dev`, `deploy`             | Optional. Looked up from the bot token when unset. |
| `DISCORD_GUILD_ID`   | `discord0.config.ts` in the starter | Your test server's ID.                             |
| `PORT`               | `dev`, the Node.js and Bun servers  | The port to listen on. Default: 3000.              |
| `CRON_SECRET`        | The Vercel task route               | Required for scheduled tasks on Vercel.            |
| `DISCORD0_TASKS`     | The Node.js and Bun servers         | `off` stops this server running scheduled tasks.   |
