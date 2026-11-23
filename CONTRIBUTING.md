# Contributing

Thanks for helping improve discord0. Bug reports, docs fixes, and pull requests
are all welcome.

## Setup

This is a [Turborepo](https://turborepo.com) monorepo with Bun workspaces. Use
Bun 1.4.4, pinned by `packageManager` in `package.json` and installed by CI.

```sh
bun install --frozen-lockfile
```

## Scripts

| Command                 | What it does                                                                     |
| ----------------------- | -------------------------------------------------------------------------------- |
| `bun lint`              | Bun's built-in linter (Bun canary only, for now)                                 |
| `bun run typecheck`     | `bun check` in every package                                                     |
| `bun run test`          | `bun test` in every package                                                      |
| `bun run format`        | `bun fmt`                                                                        |
| `bun run format:check`  | `bun fmt --check`                                                                |
| `bun run test:starter`  | Packs every package, generates a starter, installs, and builds each target       |
| `bun run test:managers` | Follows the README with npm, pnpm, Yarn, and Bun (needs Node.js, pnpm, and Yarn) |
| `bun run build`         | Builds the docs site in `apps/docs`                                              |
| `bun run docs`          | Serves the docs site locally with hot reload                                     |

`test:starter` needs registry access; it never deploys or contacts Discord.

## Conventions

- **Formatting and linting.** Settings live in the `[fmt]` and `[lint]`
  sections of `bunfig.toml`, which skip the generated Discord OpenAPI types.
- **`bun lint` is canary-only.** CI runs it with Bun canary in a separate job.
  On stable Bun it fails with `Script not found "lint"`. Don't add a `lint`
  package script that calls `bun lint`: on stable Bun, that script calls itself
  forever.
- **OpenAPI types.** Regenerate them (exported as `discord0/openapi`) with
  `bun run openapi` in `packages/discord0`.
- **Errors.** Throw `Discord0Error` with a code from `src/errors.ts`. Run
  `bun run errors:docs` in `packages/discord0` after changing the catalog.
  [AGENTS.md](AGENTS.md#errors) has the full rules.
- **Changelog.** Record user-facing changes in [CHANGELOG.md](CHANGELOG.md).

## Packaging and publishing

- Packages publish their TypeScript source.
- The `discord0` binary is `bin/discord0.js`, plain JavaScript so Node.js can
  start it from `npx`. It runs the TypeScript CLI on Bun, falling back to the
  `@oven/bun-*` binary pinned in `optionalDependencies`. Keep that pin at the
  `packageManager` version.
- Pack and publish with Bun, which replaces the adapters' `workspace:^` peer
  ranges with the released version.
- All packages are private until published. Projects generated from this
  checkout depend on it through `file:` paths into `packages/`. After publish,
  `npx discord0 init` writes matching registry versions (`^0.1.0`) instead.
- The packages ship without READMEs; the root README is the only one.

## Docs site

`apps/docs` is a [Starlight](https://starlight.astro.build) site that can use
Svelte components through `@astrojs/svelte`. It isn't deployed or published to
npm yet; run it locally with `bun run docs`.
