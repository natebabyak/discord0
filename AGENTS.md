# Agent guide for this repository

discord0 is a Hono-style router for Discord HTTP interactions on serverless
hosts. This file is for agents changing discord0 itself. Agents building a bot
_with_ discord0 should read
[`packages/discord0/skills/discord0/SKILL.md`](packages/discord0/skills/discord0/SKILL.md),
which ships in the npm package.

## Layout

| Path                              | What                                                                   |
| --------------------------------- | ---------------------------------------------------------------------- |
| `packages/discord0/src`           | The router, contexts, REST client, components, tasks, webhooks, events |
| `packages/discord0/src/errors.ts` | The error catalog: every error code, with its why and fix              |
| `packages/discord0/bin`           | The `discord0` CLI (`init`, `dev`, `sync`, `deploy`, `task`, `test`)   |
| `packages/discord0/template`      | What `discord0 init` copies into a new project                         |
| `packages/adapter-*`              | One package per host                                                   |
| `examples/*`                      | Runnable feature examples, each with tests                             |
| `apps/docs`                       | The Starlight docs site                                                |

## Verify every change

```sh
bun run typecheck
bun run test          # one rate-limit test is timing-sensitive; rerun it once if it fails
bun run format:check  # bun run format fixes it
```

## Errors

Errors are part of the API, and agents read them, so every message must say
what went wrong, why, and how to fix it.

- Throw `Discord0Error` with a code from `errorCatalog` in `src/errors.ts`.
  Adapters import it from `"discord0"`. Don't throw bare `Error`, `TypeError`,
  or `RangeError` from library code.
- The detail (the second argument) names the specific values: which command,
  path, option, or limit, and what was received. Leave the general rule to the
  catalog's `why`.
- When a fix depends on the occurrence, such as the valid task names, pass
  `{ fix }`. Otherwise the catalog's general fix applies.
- Log recovered failures with `logError(code, detail, error)`, not with a bare
  `console.error`.
- A new code needs a catalog entry: `area`, `summary`, `why`, `fix`, and
  optionally `example`. Then run `bun run errors:docs` in `packages/discord0`
  to regenerate `ERRORS.md` and the docs site's error reference.
  `tests/errors.test.ts` fails when the generated files are stale, when a
  code is unused, or when a code in use isn't cataloged.
- Codes are stable. Rename one only with a CHANGELOG entry.
- In tests, assert on the code or on the detail (`toThrow("[DUPLICATE_COMMAND]")`),
  not on the why and fix text.

## Docs

- Pages live in `apps/docs/src/content/docs`. Each has a `title` and a
  one-line `description`, which become `llms.txt`.
- `reference/errors.md` is generated. Edit `src/errors.ts` instead.
- Record user-facing changes in `CHANGELOG.md`.
- Keep the `SKILL.md` primer short and its code compiling. When the public API
  changes, update its cheat sheet.

See [CONTRIBUTING.md](CONTRIBUTING.md) for the remaining conventions:
formatting, packaging, and publishing.
