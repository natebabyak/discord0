# Changelog

All notable changes to Discord0 are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - Unreleased

### Changed

- The API is a minimal, Hono-style router: `import { Discord } from "discord0"`,
  `const app = new Discord()`, then `app.command`, `app.user`, `app.message`,
  `app.autocomplete`, `app.component`, `app.modal`, `app.route`, and
  `app.onError`. Entry points `export default app`.
  - Handlers receive a context `c` and may return a string or message to reply.
  - Slash command options are typed from their definitions on `c.options`.
  - Component and modal custom IDs accept templates directly, such as
    `"approve:{itemId}"`, with typed `c.params`. Exact IDs take precedence;
    duplicate or overlapping templates are rejected when registered.
- The repository is a Turborepo monorepo. `discord0` is one package, and each
  deployment adapter is its own: `@discord0/adapter-cloudflare`,
  `@discord0/adapter-vercel`, `@discord0/adapter-netlify`, and
  `@discord0/adapter-aws`. Adapters export a function named after their target,
  such as `cloudflare(app)`, and a `DeployTarget` as `target` from `/deploy`.
- Every package uses named exports only; `discord0` has no default export.
- `@discord0/adapter-aws` serves the app from an AWS Lambda Function URL with
  response streaming and deploys with Serverless Framework v3.
- The CLI has three commands: `init`, `dev`, and `deploy`. `init` replaces
  `create` and takes `--adapter`. Command sync moved into `dev --guild <id>`
  (resyncs when definitions change) and `deploy` (global by default, `--guild`
  or `--no-sync`).
- Formatting uses `bun fmt`, linting uses `bun lint`, type checking uses
  `bun check`, and tests use `bun test`, replacing Oxfmt and Oxlint.

### Removed

- The feature composition API (`createClient`, `*Feature`, `clientFeatures`),
  `createApp`, the `createCommand` builder, Standard Schema validators, and
  externally invoked tasks.
- The examples, and the `core`, `commands`, `components`, `features/*`,
  `adapters/*`, and `tasks` subpaths.
