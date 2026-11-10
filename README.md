# Discord0

A Discord application framework for serverless deployment, developed in a Bun
workspace.

Licensed under the [MIT License](LICENSE), copyright 2026 Nate Babyak.

- [packages/discord0](packages/discord0/README.md): framework, public API, CLI,
  starter template, and tests. This is the package published as `discord0`.
- [apps](apps/README.md): example applications using the local framework through
  `workspace:*` dependencies.
- [apps/ping](apps/ping/README.md): a signed HTTP endpoint with `/ping`.

## Development

```sh
bun install --frozen-lockfile
bun run typecheck
bun test
```

Install dependencies at the root; the workspace shares one `bun.lock`. Examples
resolve `discord0` to `packages/discord0`, so edits to the framework are immediately
available to them. The repository root and examples are private packages.

Run the formatter and linter from the repository root:

```sh
bun run format        # Format files
bun run format:check  # Check formatting without writing
bun run lint          # Check for lint issues
bun run lint:fix      # Apply automatic lint fixes
```

Formatting uses Oxfmt and linting uses Oxlint from the workspace dependencies.
Both skip the generated Discord API schema. Their settings live in
`.oxfmtrc.json` and `.oxlintrc.json`.

To run the ping bot locally, copy `apps/ping/.env.example` to `apps/ping/.env`,
fill in the credentials, and run `bun run sync --global` once to register
commands. Then run `bun dev` from the root. The endpoint listens at
`http://127.0.0.1:3000/interactions`; expose it through an HTTPS tunnel and set
Discord's Interactions Endpoint URL to that tunnel's `/interactions` URL.

Choose the command scope explicitly on each sync:

```sh
bun run sync --global
bun run sync --guild YOUR_SERVER_ID
```

Sync bulk-replaces commands in the selected scope, deleting definitions removed
from the app. `GUILD_ID` and `DISCORD_GUILD_ID` do not select the scope.

Regenerate the Discord API schema with `bun run schema`.

Deploy the example from `apps/ping` with `bun run deploy cloudflare`,
`bun run deploy vercel -- --prod`, or `bun run deploy netlify -- --prod`.
Add `--dry-run` before `--` to build without uploading. Configure the provider's
runtime credentials as described in the [deployment guide](packages/discord0/template/README.md#deploy).

## Create an application

After publishing the framework:

```sh
bunx discord0 create my-app
```

Omit `my-app` to initialize an empty current directory. From this checkout, use
`bun packages/discord0/bin/create.mjs create my-app`. Generated projects use the
matching published framework version; examples in this repository use the local
workspace package.

See the [framework README](packages/discord0/README.md) for API documentation and
the [starter guide](packages/discord0/template/README.md) for deployment setup.

## Package

Pack the framework independently from the workspace root:

```sh
cd packages/discord0
bun pm pack
```

The package includes the CLI and starter template. Example applications and
workspace tooling are excluded from the published artifact.
