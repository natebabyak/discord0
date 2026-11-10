# Ping example

A Discord app with a `/ping` command that replies with `Pong!`.
The example uses the framework at the repository root through `file:../..`.
Use Bun 1.4.4, pinned in the repository's `.bun-version`. The minimum supported
Bun version is 1.4.4.

From the repository root:

```sh
bun install --frozen-lockfile
cd examples/ping
bun install
cp .env.example .env
```

Fill in `DISCORD_APPLICATION_ID`, `DISCORD_BOT_TOKEN`, and `DISCORD_PUBLIC_KEY`.
Register the command globally or in a development server:

```sh
bun run sync --global
# Or: bun run sync --guild YOUR_SERVER_ID
bun dev
```

Expose `http://127.0.0.1:3000/interactions` through an HTTPS tunnel and set
Discord's Interactions Endpoint URL to the tunnel's `/interactions` URL.
Try `/ping` in Discord.

Run `bun run typecheck` to check the example. See the
[deployment guide](../../template/README.md#deploy) for provider setup.
