# Discord0

Opt-in Discord REST, rate limiting, HTTP/Gateway interactions, commands, and tasks
for Bun. `createClient({ features: [...] })` infers only the selected APIs and keeps
unused implementations out of tree-shaken bundles. See the [workspace documentation](../../README.md)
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
