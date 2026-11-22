---
title: Local development
description: Run your app locally with hot reload, command sync, and an HTTPS tunnel.
sidebar:
  order: 3
---

`discord0 dev` runs your app on your machine, whichever adapter the project
uses.

```sh
npx discord0 dev
```

It:

- Serves the app at `http://127.0.0.1:3000/interactions`. Set `PORT` to use
  another port.
- Loads `.env` and `.env.local` from the project directory.
- Reloads when you save a file.
- Registers your commands with your test server when it starts, and again
  whenever the command definitions change.

The entry point is `src/index.ts`, or `entry` in
[`discord0.config.ts`](/guides/configuration/). Pass a path to use another
one: `npx discord0 dev src/other.ts`.

## Command sync

`dev` syncs commands to the server in `DISCORD_GUILD_ID`, or to `guild` in
`discord0.config.ts`. Sync replaces every command registered with that server,
so the server always matches your code.

- `--guild <id>` syncs to another server for this run.
- `--no-sync` skips syncing.
- `--tunnel` starts a Cloudflare Quick Tunnel (see below).
- `sync: { dev: false }` in the config turns it off for good.

If no server ID is set, `dev` prints a reminder and serves without syncing.

## HTTPS tunnel

Discord sends interactions only to public HTTPS URLs, so a local server needs
a tunnel. Pass `--tunnel` to start a Cloudflare Quick Tunnel in the same
process (no account needed):

```sh
npx discord0 dev --tunnel
```

It prints an `https://…/interactions` URL. Set that as **Interactions Endpoint
URL** on your application's **General Information** page in the
[Developer Portal](https://discord.com/developers/applications). Without the
flag, `dev` prints a one-line tip and otherwise behaves as before.

If `cloudflared` cannot start (for example `bun x cloudflared` fails), `dev`
keeps serving locally and prints install instructions. You can also start a
tunnel yourself in another terminal:

```sh
# Cloudflare Quick Tunnel
cloudflared tunnel --url http://127.0.0.1:3000

# ngrok
ngrok http 3000
```

Quick tunnels get a new URL each time they start, so update the endpoint after
restarting the tunnel. An application has one endpoint at a time; if you also
have a deployed copy, consider a separate development application with its own
`.env`.

## Deferred work while developing

`dev` always runs on Bun as a long-lived process, so deferred replies finish
however long they take. A handler that works locally can still hit your host's
limit in production; check [Deferred work](/guides/deferred-work/) for your
adapter.
