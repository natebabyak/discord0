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

| Command                 | What it does                                                                                                |
| ----------------------- | ----------------------------------------------------------------------------------------------------------- |
| `bun run lint`          | Lints the repo with `oxlint`                                                                                |
| `bun run format`        | Formats the repo with `oxfmt`                                                                               |
| `bun run format:check`  | Checks formatting with `oxfmt --check`                                                                      |
| `bun run typecheck`     | Runs `bun check` in every package and example                                                               |
| `bun run test`          | Runs `bun test` in every package and in `examples/testing`                                                  |
| `bun run test:starter`  | Packs every package, generates a starter, then installs, type checks, tests, and builds it for each adapter |
| `bun run test:managers` | Follows the README with npm, pnpm, Yarn, and Bun (needs Node.js, pnpm, and Yarn)                            |
| `bun run build`         | Builds the docs site in `apps/docs`                                                                         |
| `bun run docs`          | Serves the docs site locally with hot reload                                                                |

`test:starter` needs registry access and Bun 1.4.4 exactly. It never deploys or
contacts Discord.

## Conventions

- **Formatting and linting.** Configured in `.oxfmtrc.json` and `.oxlintrc.json`,
  which skip the generated Discord OpenAPI types.
- **OpenAPI types.** Regenerate them (exported as `discord0/openapi`) with
  `bun run openapi` in `packages/discord0`.
- **TypeScript config.** Every package and example extends
  `@discord0/tsconfig/base.json` from `packages/tsconfig`. Examples list
  `"@discord0/tsconfig": "workspace:*"` in their `devDependencies`. Published
  packages resolve it from the root `package.json` instead, so their packed
  manifests never name the private package. The starter
  in `packages/discord0/template` keeps its own `tsconfig.json`, since it ships
  to users.
- **Errors.** Throw `Discord0Error` with a code from `src/errors.ts`. Run
  `bun run errors:docs` in `packages/discord0` after changing the catalog.

## Packaging and publishing

- Packages publish their TypeScript source. All seven published packages
  share one version, currently `0.1.0-alpha.0`. `@discord0/tsconfig` is
  private and never published.
- The `discord0` binary is `bin/discord0.js`, plain JavaScript so Node.js can
  start it from `npx`. It runs the TypeScript CLI on Bun, falling back to the
  `@oven/bun-*` binary pinned in `optionalDependencies`. Keep that pin at the
  `packageManager` version.
- `discord0 init` run from this checkout writes `file:` paths into `packages/`.
  Run from an installed package, it writes the registry range (`^0.1.0-alpha.0`).
- Each package has a short `README.md` for its npm page. The root README is the
  full one.

To publish a release:

1. Set the same `version` in every `packages/*/package.json`, and in the
   `User-Agent` string in `packages/discord0/src/rest/create-rest.ts`.
2. Run `bun install` to update `bun.lock`.
3. Check what a package ships: `bun pm pack --dry-run` in its directory.
4. Log in with `bunx npm login`, then publish: `bun publish --recursive`.

`bun publish --recursive` skips private workspaces and versions already on the
registry. Bun replaces the adapters' `workspace:^` peer ranges with the
released version (`^0.1.0-alpha.0`).
`publishConfig` in each package sets public access. Every release goes to the
`latest` dist-tag until a stable release exists, so `npx discord0` always gets
the newest alpha.

## Docs site

`apps/docs` is a [Starlight](https://starlight.astro.build) site that can use
Svelte components through `@astrojs/svelte`. Run it locally with `bun run docs`.
