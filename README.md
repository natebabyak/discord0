# Discord0

A Discord application framework for serverless deployment, developed in a Bun
workspace.

- [packages/discord0](packages/discord0/README.md): framework, public API, CLI,
  starter template, and tests. This is the package published as `discord0`.
- [apps](apps/README.md): example applications using the local framework through
  `workspace:*` dependencies.
- [apps/http](apps/http/README.md): a serverless signed HTTP endpoint with `/ping`.

## Development

```sh
bun install --frozen-lockfile
bun run typecheck
bun test
```

Install dependencies at the root; the workspace shares one `bun.lock`. Examples
resolve `discord0` to `packages/discord0`, so edits to the framework are immediately
available to them. The repository root and examples are private packages.

Regenerate the Discord API schema with `bun run schema`.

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
