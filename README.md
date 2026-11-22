# Discord0

A minimal, [Hono](https://hono.dev)-style router for Discord HTTP interactions,
deployed to serverless hosts.

```ts
import { Discord } from "discord0";

const app = new Discord();

app.command("ping", "Replies with Pong!", () => "Pong!");
app.component("approve:{id}", (c) => c.update(`Approved ${c.params.id}`));

export default app;
```

## Quick start

You need [Bun](https://bun.sh/docs/installation) 1.4.4 or newer and an
application from the [Discord Developer Portal](https://discord.com/developers/applications).

```sh
bunx discord0 init my-bot   # --adapter vercel | netlify | aws | node | bun (default: cloudflare)
cd my-bot
bun install
cp .env.example .env        # fill in your credentials and test server ID
bun dev                     # serve /interactions locally and sync commands to your test server
```

Expose `http://127.0.0.1:3000/interactions` through an HTTPS tunnel and set the
tunnel URL as your application's Interactions Endpoint URL, then try `/ping`.

When you're ready to ship:

```sh
bun run deploy              # bundle, upload with the provider's CLI, and sync commands globally
```

Set `DISCORD_PUBLIC_KEY` and `DISCORD_BOT_TOKEN` with your provider, then set
the printed `Interactions endpoint` as your Interactions Endpoint URL. Local
`.env` files never leave your machine.

The project's adapter is set in `discord0.config.ts`:

```ts
import adapter from "@discord0/adapter-cloudflare";
import { defineConfig } from "discord0";

export default defineConfig({
  adapter: adapter(),
  guild: process.env.DISCORD_GUILD_ID,
});
```

To switch providers, install another adapter, such as
`bun add -d @discord0/adapter-vercel`, and import it there instead.

## Packages

| Package                                                       | Contents                                                                  |
| ------------------------------------------------------------- | ------------------------------------------------------------------------- |
| [`discord0`](packages/discord0)                               | The router, typed REST, components, and the CLI (`init`, `dev`, `deploy`) |
| [`@discord0/adapter-cloudflare`](packages/adapter-cloudflare) | Cloudflare Workers                                                        |
| [`@discord0/adapter-vercel`](packages/adapter-vercel)         | Vercel Functions                                                          |
| [`@discord0/adapter-netlify`](packages/adapter-netlify)       | Netlify Functions                                                         |
| [`@discord0/adapter-aws`](packages/adapter-aws)               | AWS Lambda (Function URL)                                                 |
| [`@discord0/adapter-node`](packages/adapter-node)             | A Node.js server you run yourself                                         |
| [`@discord0/adapter-bun`](packages/adapter-bun)               | A `Bun.serve` server you run yourself                                     |

## Development

This is a [Turborepo](https://turborepo.com) monorepo with Bun workspaces. Use
Bun 1.4.4, pinned by `packageManager` in `package.json` and installed by CI.

```sh
bun install --frozen-lockfile
bun lint              # Bun's built-in linter (Bun canary only, for now)
bun run typecheck     # bun check (type checking) in every package
bun run test          # bun test in every package
bun run format        # bun fmt
bun run format:check  # bun fmt --check
bun run test:starter  # packs every package, generates a starter, installs, and builds each target
```

Formatter and linter settings live in the `[fmt]` and `[lint]` sections of
`bunfig.toml`, which skip the generated Discord OpenAPI types. `bun lint` ships
only in Bun canary builds so far; CI runs it with canary in a separate job, and
on a stable Bun it fails with `Script not found "lint"`. Don't add a `lint`
package script that calls `bun lint`: on stable Bun, that script calls itself
forever. Regenerate the OpenAPI types (exported as `discord0/openapi`) with
`bun run openapi` in `packages/discord0`. `test:starter` needs registry access;
it never deploys or contacts Discord.

All packages are private until published. Projects generated from this checkout
depend on it through `file:` paths.

## License

Discord0 and its starter code use the [MIT License](LICENSE), copyright 2026
Nate Babyak. Generated projects include the starter's license.
