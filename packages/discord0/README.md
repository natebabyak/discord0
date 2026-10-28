# Discord0

Typed Discord REST and rate limiting with opt-in HTTP/Gateway interactions,
commands, and tasks for Bun. `createClient({ features: { ... } })` always provides
REST and infers the selected optional APIs, keeping unused implementations out of
tree-shaken bundles. Command autocomplete is included with commands; command loading
and syncing are standalone utilities. See the [workspace documentation](../../README.md)
and [HTTP example](../../examples/http.ts) for setup, usage, and migration.

From this directory:

```sh
bun bin/create.mjs my-bot
bun run typecheck
bun test
```

`bin/create.mjs` copies the bundled `template/` into a new or empty directory.
The generated README covers credentials, command sync, HTTP serving, and tasks.

`bun run schema` regenerates `src/generated/discord-api.d.ts` from Discord's OpenAPI specification.
