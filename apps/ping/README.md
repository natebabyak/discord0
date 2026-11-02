# Ping example

A serverless `/ping` command that replies with `Pong!`, using the local `discord0`
workspace package. It includes a signed Fetch endpoint, invocation-scoped
`waitUntil`, and command sync as a separate deployment step.

From the repository root:

```sh
bun install
cd apps/ping
cp .env.example .env
# Fill in PUBLIC_KEY, BOT_TOKEN and APPLICATION_ID; optionally set GUILD_ID.
bun run typecheck
bun run sync
bun dev
```

After setup, `bun dev` also works from the repository root. It starts
`http://127.0.0.1:3000/interactions` with hot reload; set `PORT` to change the port.
Expose that endpoint through an HTTPS tunnel and set Discord's Interactions
Endpoint URL to the tunnel's `/interactions` URL to use `/ping` locally.

Deploy `src/index.ts` with your serverless host's TypeScript bundler. Configure
`PUBLIC_KEY` as an environment binding and `BOT_TOKEN` as a secret if handlers need
bot REST calls. Adapt `fetch(request, env, execution)` to the host's invocation
API and forward its lifetime hook to `waitUntil`. Set the Discord Interactions
Endpoint URL to `https://YOUR-HOST/interactions`.

The host owns production serving and deployment configuration. Keep this
example's `discord0` dependency as `workspace:*` to use framework changes directly.
See the [starter guide](../../packages/discord0/template/README.md) for details.
