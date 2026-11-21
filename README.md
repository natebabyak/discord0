# Discord0

A minimal, [Hono](https://hono.dev)-style router for Discord HTTP interactions,
deployed to serverless hosts.

```ts
import Discord from "discord0";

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

| Package                                       | Contents                                                                  |
| --------------------------------------------- | ------------------------------------------------------------------------- |
| [`discord0`](packages/discord0)               | The router, typed REST, components, and the CLI (`init`, `dev`, `deploy`) |
| [`@discord0/cloudflare`](packages/cloudflare) | Cloudflare Workers adapter and deploy target                              |
| [`@discord0/vercel`](packages/vercel)         | Vercel Functions adapter and deploy target                                |
| [`@discord0/netlify`](packages/netlify)       | Netlify Functions adapter and deploy target                               |

## Development

This is a [Turborepo](https://turborepo.com) monorepo with Bun workspaces. Use
Bun 1.4.4 from `.bun-version`, the version CI installs.

```sh
bun install --frozen-lockfile
bun run lint          # bun check (type checking) in every package
bun run test          # bun test in every package
bun run format        # bun fmt
bun run format:check  # bun fmt --check
bun run test:starter  # packs every package, generates a starter, installs, and builds each target
```

Formatter settings live in the `[fmt]` section of `bunfig.toml`, which skips
the generated Discord API schema. Regenerate that schema with
`bun run schema` in `packages/discord0`. `test:starter` needs registry access;
it never deploys or contacts Discord.

All packages are private until published. Projects generated from this checkout
depend on it through `file:` paths.

## License

Discord0 and its starter code use the [MIT License](LICENSE), copyright 2026
Nate Babyak. Generated projects include the starter's license.
