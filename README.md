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

You need [Node.js](https://nodejs.org) 22 or newer (or [Bun](https://bun.sh))
and an application from the [Discord Developer Portal](https://discord.com/developers/applications).
Any of npm, pnpm, Yarn, or Bun can install the project; the examples use npm.

```sh
npx discord0 init my-bot    # --adapter vercel | netlify | aws | node | bun (default: cloudflare)
cd my-bot
npm install
cp .env.example .env        # fill in your credentials and test server ID
npx discord0 dev            # serve /interactions locally and sync commands to your test server
```

Expose `http://127.0.0.1:3000/interactions` through an HTTPS tunnel and set the
tunnel URL as your application's Interactions Endpoint URL, then try `/ping`.

When you're ready to ship:

```sh
npx discord0 deploy         # bundle, upload with the provider's CLI, and sync commands globally
```

Set `DISCORD_PUBLIC_KEY` and `DISCORD_BOT_TOKEN` with your provider, then set
the printed `Interactions endpoint` as your Interactions Endpoint URL. Local
`.env` files never leave your machine.

The starter's `dev`, `deploy`, `sync`, and `typecheck` scripts run the same
commands, so `npm run dev`, `pnpm dev`, `yarn dev`, and `bun dev` work too. The
CLI runs on Bun. Started by Bun 1.4.4 or newer, as with `bun dev`, it runs
there; otherwise it uses the Bun binary that installs with `discord0`, so you
don't need Bun yourself. With
Yarn, the starter's `.yarnrc.yml` installs into `node_modules`, since Bun doesn't
read Plug'n'Play.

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
`npm install -D @discord0/adapter-vercel`, and import it there instead.

## Packages

| Package                                                       | Contents                                                      |
| ------------------------------------------------------------- | ------------------------------------------------------------- |
| [`discord0`](packages/discord0)                               | The router, components, and the CLI (`init`, `dev`, `deploy`) |
| [`@discord0/adapter-cloudflare`](packages/adapter-cloudflare) | Cloudflare Workers                                            |
| [`@discord0/adapter-vercel`](packages/adapter-vercel)         | Vercel Functions                                              |
| [`@discord0/adapter-netlify`](packages/adapter-netlify)       | Netlify Functions                                             |
| [`@discord0/adapter-aws`](packages/adapter-aws)               | AWS Lambda (Function URL)                                     |
| [`@discord0/adapter-node`](packages/adapter-node)             | A Node.js server you run yourself                             |
| [`@discord0/adapter-bun`](packages/adapter-bun)               | A `Bun.serve` server you run yourself                         |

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
bun run test:managers # follows the README with npm, pnpm, Yarn, and Bun (needs Node.js, pnpm, and Yarn)
```

Formatter and linter settings live in the `[fmt]` and `[lint]` sections of
`bunfig.toml`, which skip the generated Discord OpenAPI types. `bun lint` ships
only in Bun canary builds so far; CI runs it with canary in a separate job, and
on a stable Bun it fails with `Script not found "lint"`. Don't add a `lint`
package script that calls `bun lint`: on stable Bun, that script calls itself
forever. Regenerate the OpenAPI types (exported as `discord0/openapi`) with
`bun run openapi` in `packages/discord0`. `test:starter` needs registry access;
it never deploys or contacts Discord.

Packages publish their TypeScript source. The `discord0` binary is
`bin/discord0.js`, plain JavaScript so Node.js can start it from `npx`; it runs
the TypeScript CLI on Bun, falling back to the `@oven/bun-*` binary pinned in
`optionalDependencies` (keep it at the `packageManager` version). Pack and
publish with Bun, which replaces the adapters' `workspace:^` peer ranges with
the released version.

All packages are private until published. Projects generated from this checkout
depend on it through `file:` paths.

## License

Discord0 and its starter code use the [MIT License](LICENSE), copyright 2026
Nate Babyak. Generated projects include the starter's license.
