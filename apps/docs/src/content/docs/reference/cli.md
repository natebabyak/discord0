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

## Interactive prompts

When stdin and stdout are both TTYs and `CI` is unset, `discord0` prompts for
missing arguments — including options that have a default, with the default
preselected (for example, `init` prompts for the directory and adapter with
Cloudflare preselected).

- Every prompt has a matching flag or argument. Passing a flag skips only that
  prompt; any other missing values are still prompted.
- Prompts work on all platforms, including Windows.
- With `-y` / `--yes`, `--no-interactive`, `CI` set, or non-TTY stdin/stdout,
  the CLI never prompts: it uses defaults and errors on missing required
  values.

| Option             | Description                                                                     |
| ------------------ | ------------------------------------------------------------------------------- |
| `-y`, `--yes`      | Accept defaults and skip prompts (all commands except `test`).                  |
| `--no-interactive` | Never prompt; use defaults or error on missing required values (except `test`). |

## `init`

```sh
discord0 init [directory] [--directory <path>] [--adapter <name>] [-y|--yes] [--no-interactive]
```

Copies the starter into `directory`, or the current directory, which must be
new or empty. It doesn't install anything.

| Option               | Description                                                          |
| -------------------- | -------------------------------------------------------------------- |
| `--directory <path>` | Target directory (alternative to the positional `directory`).        |
| `--adapter <name>`   | `cloudflare` (default), `vercel`, `netlify`, `aws`, `node`, or `bun` |
| `-y`, `--yes`        | Accept defaults (`.` and `cloudflare`) without prompting.            |
| `--no-interactive`   | Never prompt; use defaults.                                          |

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
discord0 sync [entrypoint] [--scope <global|guild>] [--guild <id>] [-y|--yes] [--no-interactive]
```

Registers the app's commands with Discord, replacing the current set in that
scope. Loads `.env` and `.env.local` for `DISCORD_BOT_TOKEN` and the optional
`APPLICATION_ID`.

| Option                    | Description                                                            |
| ------------------------- | ---------------------------------------------------------------------- |
| `--scope <global\|guild>` | Every server (default), or the test server from `guild` in the config. |
| `--guild <id>`            | Sync to this server. Implies `--scope guild`.                          |
| `-y`, `--yes`             | Accept defaults (`global`) without prompting.                          |
| `--no-interactive`        | Never prompt; use defaults or error if a guild ID is required.         |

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
| `--adapter <name>`        | Host adapter (alternative to the positional `adapter`).                                                                          |
| `--prod`                  | Production on Vercel and Netlify, the `prod` stage on AWS. Default: preview, draft, or the `dev` stage. No effect on Cloudflare. |
| `--dry-run`               | Build without uploading or syncing.                                                                                              |
| `--scope <global\|guild>` | Sync scope. Default: `sync.deploy` in the config, or `global`.                                                                   |
| `--guild <id>`            | Sync commands to one server instead of globally.                                                                                 |
| `--no-sync`               | Skip command sync.                                                                                                               |
| `-y`, `--yes`             | Skip discord0's own prompts (pass provider `--yes` after `--`).                                                                  |
| `--no-interactive`        | Never prompt; error if required values (such as adapter) are missing.                                                            |

Flags after `--` pass through to the provider's CLI unchanged.

## `task`

```sh
discord0 task [name] [entrypoint] [--name <name>] [-y|--yes] [--no-interactive]
```

Runs one [scheduled task](/guides/scheduled-tasks/) once, now, loading `.env`
and `.env.local`. When `name` is omitted on a TTY with `CI` unset, prompts to
choose from the app's registered tasks. It exits with an error if the task
throws.

| Option             | Description                                       |
| ------------------ | ------------------------------------------------- |
| `--name <name>`    | Task name (alternative to the positional `name`). |
| `-y`, `--yes`      | Skip prompts (errors if no task name is passed).  |
| `--no-interactive` | Never prompt (errors if no task name is passed).  |

## `test`

```sh
discord0 test [bun test options]
```

Runs `bun test` in the project on the Bun the CLI uses, so npm, pnpm, and Yarn
projects need no Bun of their own. Options pass through to `bun test`. See
[Testing](/guides/testing/).

## Environment variables

| Variable             | Used by                             | Description                                                                  |
| -------------------- | ----------------------------------- | ---------------------------------------------------------------------------- |
| `DISCORD_PUBLIC_KEY` | The app                             | Verifies that requests come from Discord.                                    |
| `DISCORD_BOT_TOKEN`  | The app, `sync`, `dev`, `deploy`    | Sends replies and syncs commands.                                            |
| `APPLICATION_ID`     | `sync`, `dev`, `deploy`             | Optional. Looked up from the bot token when unset.                           |
| `DISCORD_GUILD_ID`   | `discord0.config.ts` in the starter | Your test server's ID.                                                       |
| `PORT`               | `dev`, the Node.js and Bun servers  | The port to listen on. Default: 3000.                                        |
| `CRON_SECRET`        | The Vercel task route               | Required for scheduled tasks on Vercel.                                      |
| `DISCORD0_TASKS`     | The Node.js and Bun servers         | `off` stops this server running scheduled tasks.                             |
| `CI`                 | The CLI                             | When set (anything other than `0` or `false`), disables interactive prompts. |
