# Discord0

Opt-in Discord REST, rate limiting, HTTP/Gateway interactions, commands, and tasks
for Bun. `createClient({ features: [...] })` infers only the selected APIs and keeps
unused implementations out of tree-shaken bundles. See the [workspace documentation](../../README.md)
and [HTTP example](../../examples/http.ts) for setup, usage, and migration.

From this directory:

```sh
bun run typecheck
bun test
```

`bun run schema` regenerates `src/generated/discord-api.d.ts` from Discord's OpenAPI specification.
