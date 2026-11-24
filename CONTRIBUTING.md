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
| `bun run lint`          | Lints the repo with `oxlint`                                                     |
| `bun run format`        | Formats the repo with `oxfmt`                                                    |
| `bun run format:check`  | Checks formatting with `oxfmt --check`                                           |
| `bun run typecheck`     | `bun check` in every package                                                     |
| `bun run test`          | `bun test` in every package                                                      |
| `bun run test:starter`  | Packs every package, generates a starter, installs, and builds each target       |
| `bun run test:managers` | Follows the README with npm, pnpm, Yarn, and Bun (needs Node.js, pnpm, and Yarn) |
| `bun run build`         | Builds the docs site in `apps/docs`                                              |
| `bun run docs`          | Serves the docs site locally with hot reload                                     |

`test:starter` needs registry access; it never deploys or contacts Discord.

## Conventions

- **Formatting and linting.** Configured in `.oxfmtrc.json` and `.oxlintrc.json`,
  which skip the generated Discord OpenAPI types.
- **OpenAPI types.** Regenerate them (exported as `discord0/openapi`) with
  `bun run openapi` in `packages/discord0`.
- **Errors.** Throw `Discord0Error` with a code from `src/errors.ts`. Run
  `bun run errors:docs` in `packages/discord0` after changing the catalog.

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
Svelte components through `@astrojs/svelte`. Run it locally with `bun run docs`.
