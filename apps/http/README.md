# HTTP interactions example

A serverless Discord application using the local `discord0` workspace package.
It includes `/ping`, a signed Fetch endpoint, invocation-scoped `waitUntil`, and
command sync as a separate deployment step.

From the repository root:

```sh
bun install
cd apps/http
cp .env.example .env
# Fill in BOT_TOKEN and APPLICATION_ID; optionally set GUILD_ID.
bun run typecheck
bun run sync
```

Deploy `src/index.ts` with your serverless host's TypeScript bundler. Configure
`PUBLIC_KEY` as an environment binding and `BOT_TOKEN` as a secret if handlers need
bot REST calls. Adapt `fetch(request, env, execution)` to the host's invocation
API and forward its lifetime hook to `waitUntil`. Set the Discord Interactions
Endpoint URL to `https://YOUR-HOST/interactions`.

The host owns serving, deployment configuration, and local emulation. Keep this
example's `discord0` dependency as `workspace:*` to use framework changes directly.
See the [starter guide](../../packages/discord0/template/README.md) for details.
