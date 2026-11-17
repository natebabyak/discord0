# Discord application

A serverless Discord0 starter with `/ping`, a signed HTTP interaction endpoint,
and one bot entry point in `src/index.ts`.

## Setup

Install [Bun](https://bun.sh/docs/installation) 1.4.4 or newer. Bun 1.4.4 is the
tested minimum for dependency installs and the CLI, including `bun check`.
This project's `.bun-version` pins development to 1.4.4. Confirm `bun --version`
prints `1.4.4` to use the tested version.

```sh
bun install
cp .env.example .env
# Fill in DISCORD_PUBLIC_KEY, DISCORD_BOT_TOKEN and APPLICATION_ID.
bun run typecheck
bun run sync --global
bun dev
```

The package CLI loads credentials from `.env` for command sync. Choose exactly
one scope: `bun run sync --global` or `bun run sync --guild YOUR_SERVER_ID`.
The CLI ignores `GUILD_ID` and `DISCORD_GUILD_ID`. Sync bulk-replaces the command
definitions in the selected scope, deleting definitions removed from the app.
Run it when command definitions change, separately from interaction requests.

`bun dev` starts the signed interaction endpoint at
`http://127.0.0.1:3000/interactions` with hot reload. Set `PORT` to use another
port. Expose it through an HTTPS tunnel and set the Discord application's
Interactions Endpoint URL to the tunnel's `/interactions` URL, then try `/ping`.
Bun loads credentials from `.env` automatically. The `dev` and `sync` scripts run
`discord0 dev src/index.ts` and `discord0 sync src/index.ts --global`. The package owns
the development server and sync tooling; no extra app files are needed. Sync
uses the exported `app` and its registered commands.

## Deploy

Discord0 publishes TypeScript source and requires TypeScript 7 for typechecking.
The deployment CLI transpiles and bundles that source into JavaScript for
Cloudflare Workers with `nodejs_compat` or Node.js 22 on Vercel and Netlify.
Bun runs the local tooling; the deployed bundles use the host runtime.
Custom builds must transpile TypeScript dependencies in `node_modules` and
resolve extensionless imports. The library needs Fetch APIs, Web Streams, Web
Crypto with Ed25519, and `process.env` for default credential lookup.

Run from the application directory with Bun 1.4.4 or newer installed:

```sh
bun run deploy cloudflare --dry-run
bun run deploy vercel --dry-run
bun run deploy netlify --dry-run
```

Each command bundles the named `app` export from `src/index.ts` and generates
provider files in `.discord0/<provider>`. An optional entry path follows the
provider name. Dry runs build locally without contacting a provider or importing
the app. Builds bundle TypeScript dependencies (including workspace packages);
asset imports and native addons are not supported. Local `.env` files are neither
copied nor inlined. Keep credentials in runtime environment variables.

Remove `--dry-run` to deploy. Discord0 runs `bun x wrangler deploy`,
`bun x vercel deploy`, or `bun x netlify-cli deploy` from the generated directory.
Bun downloads a provider CLI if needed. Its login/project prompts remain interactive;
CI can use that provider's usual authentication environment variables. Flags after
`--` pass directly to the provider. Relative provider paths resolve inside the
generated directory. Vercel and Netlify create preview/draft deployments by default.
Add `--prod` to deploy to production. Cloudflare Workers always deploy live, so
`--prod` has no effect there.

```sh
bun run deploy cloudflare
bun run deploy vercel --prod
bun run deploy netlify --prod
```

Set `DISCORD_PUBLIC_KEY` and `DISCORD_BOT_TOKEN` in the chosen provider before
using the endpoint. Command sync remains a separate local step; it also needs
`APPLICATION_ID` (or `DISCORD_APPLICATION_ID`). To configure secrets from the CLI
after building, run the relevant commands from the generated directory:

```sh
# Cloudflare: secret put prompts for the value and can create the Worker.
cd .discord0/cloudflare
bun x wrangler login
bun x wrangler secret put DISCORD_PUBLIC_KEY
bun x wrangler secret put DISCORD_BOT_TOKEN

# Vercel: link first, then enter each value when prompted.
cd .discord0/vercel
bun x vercel link
bun x vercel env add DISCORD_PUBLIC_KEY production
bun x vercel env add DISCORD_BOT_TOKEN production

# Netlify: link an existing project, then set its function environment.
cd .discord0/netlify
bun x netlify-cli login
bun x netlify-cli link
bun x netlify-cli env:set DISCORD_PUBLIC_KEY YOUR_PUBLIC_KEY --scope functions
bun x netlify-cli env:set DISCORD_BOT_TOKEN YOUR_BOT_TOKEN --scope functions
```

The three `cd` paths above are relative to the application directory; choose one
provider's block. Configure Vercel's `preview` environment too when using previews.
Return to the application directory and run its deploy command after setting secrets.
Use your provider dashboard to enter secrets if you prefer to avoid shell history.
The generated Cloudflare configuration enables `nodejs_compat` with a compatibility
date that exposes bindings through `process.env`. Vercel uses `@vercel/functions`
for `waitUntil`; Netlify uses its invocation context. All adapters preserve the
standard Request/Response contract and keep deferred replies alive within the
provider's execution time limit.

Generated bundles and configs are replaced on each build; provider project links
inside those directories are retained. For custom domains, bindings, or provider
configuration, use the exported adapters with your own provider project instead.

After a successful deployment, Discord0 prints the URL from the provider output:

```text
Interactions endpoint: https://YOUR-HOST/interactions
```

If no URL is found, the CLI prints a provider hint. Use the `*.workers.dev` URL from
Wrangler output or the Cloudflare dashboard, the Production domain in the Vercel
project dashboard, or the site URL from `netlify-cli status` or the Netlify dashboard.
Append `/interactions` to that host URL.

Set the Discord application's Interactions Endpoint URL to the printed URL.
Install the application with application command
access, then try `/ping`. The endpoint also responds to Discord's signed PING
verification request. Local development serves the same app.

## Edit

- Add commands to `src/commands/` and explicitly export them in its `index.ts`.
- Configure the bot in `src/index.ts`. Use `createClient` for custom feature composition.
- Sync command definitions again after changing their public shape.

The exported app shares a client and rate limiter within its running instance.
Coordinate bot REST traffic externally across multiple instances.
Keep durable state in your host's storage. To run scheduled work, define tasks
with `createTask`, select `tasksFeature` with `createClient`, and call
`runTask` from your host's scheduled or queue invocation. Discord0 starts no
timers; see the
[tasks guide](https://github.com/natebabyak/discord0#externally-invoked-tasks).

Generate this starter with `bunx discord0 create` in an empty directory, or
`bunx discord0 create my-app` to create a new directory. The generated project
depends on the matching published version of Discord0. For development before
publishing, replace that dependency with a `file:` path to your checkout.

## License

The starter code uses the [MIT License](LICENSE), copyright 2026 Nate Babyak.
Retain the copyright and permission notice when redistributing the starter code
or substantial portions of it.
