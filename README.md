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

```sh
bunx discord0 init my-bot && cd my-bot && bun install
bun dev --guild YOUR_SERVER_ID
bun run deploy
```

See the [discord0 package README](packages/discord0/README.md) for the full guide.

## Packages

| Package                                                       | Contents                                                                  |
| ------------------------------------------------------------- | ------------------------------------------------------------------------- |
| [`discord0`](packages/discord0)                               | The router, typed REST, components, and the CLI (`init`, `dev`, `deploy`) |
| [`@discord0/adapter-cloudflare`](packages/adapter-cloudflare) | Cloudflare Workers adapter and deploy target                              |
| [`@discord0/adapter-vercel`](packages/adapter-vercel)         | Vercel Functions adapter and deploy target                                |
| [`@discord0/adapter-netlify`](packages/adapter-netlify)       | Netlify Functions adapter and deploy target                               |
| [`@discord0/adapter-aws`](packages/adapter-aws)               | AWS Lambda (Function URL) adapter and deploy target                       |
| [`@discord0/adapter-node`](packages/adapter-node)             | Node.js HTTP server adapter for self-hosting                              |
| [`@discord0/adapter-bun`](packages/adapter-bun)               | `Bun.serve` adapter for self-hosting                                      |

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
`bunfig.toml`, which skip the generated Discord API schema. `bun lint` ships
only in Bun canary builds so far; CI runs it with canary in a separate job, and
on a stable Bun it fails with `Script not found "lint"`. Don't add a `lint`
package script that calls `bun lint`: on stable Bun, that script calls itself
forever. Regenerate that schema with
`bun run schema` in `packages/discord0`. `test:starter` needs registry access;
it never deploys or contacts Discord.

All packages are private until published. Projects generated from this checkout
depend on it through `file:` paths.

## License

Discord0 and its starter code use the [MIT License](LICENSE), copyright 2026
Nate Babyak. Generated projects include the starter's license.
