# Discord application

A serverless [discord0](https://github.com/natebabyak/discord0) bot with
`/ping`, in one file: `src/index.ts`.

## Setup

Install [Bun](https://bun.sh/docs/installation) 1.4.4 or newer; `.bun-version`
pins the tested version.

```sh
bun install
cp .env.example .env   # DISCORD_PUBLIC_KEY, DISCORD_BOT_TOKEN, APPLICATION_ID
bun run typecheck
bun dev --guild YOUR_SERVER_ID
```

`bun dev` serves `http://127.0.0.1:3000/interactions` with hot reload (`PORT`
changes the port). With `--guild`, it syncs your commands to that server on
start and whenever they change. Expose the endpoint through an HTTPS tunnel,
set the tunnel's `/interactions` URL as your application's Interactions Endpoint
URL, then try `/ping`.

## Edit

Register handlers in `src/index.ts`:

```ts
app.command("ping", "Replies with Pong!", () => "Pong!");
app.component("approve:{id}", (c) => c.update(`Approved ${c.params.id}`));
```

Return a message to reply, or use the context (`c.reply`, `c.defer`, …). To split
features across files, create another `new Discord()` there and `app.route()` it.

## Deploy

```sh
bun run deploy --dry-run   # build .discord0/<provider> without uploading
bun run deploy             # upload, print the endpoint, sync global commands
bun run deploy --prod      # production on Vercel and Netlify, prod stage on AWS
```

`deploy` bundles `src/index.ts` with the adapter in `devDependencies` and runs the
provider's CLI through `bun x`. Login and project prompts stay interactive;
CI can use the provider's usual token environment variables. Flags after `--`
go to the provider CLI. `--guild <id>` syncs commands to one server instead of
globally, and `--no-sync` skips the sync. Command sync uses your local `.env`.

Local `.env` files are never copied into the bundle. Set `DISCORD_PUBLIC_KEY`
and `DISCORD_BOT_TOKEN` in the provider before using the endpoint:

```sh
# Cloudflare
cd .discord0/cloudflare
bun x wrangler secret put DISCORD_PUBLIC_KEY
bun x wrangler secret put DISCORD_BOT_TOKEN

# Vercel
cd .discord0/vercel
bun x vercel link
bun x vercel env add DISCORD_PUBLIC_KEY production
bun x vercel env add DISCORD_BOT_TOKEN production

# Netlify
cd .discord0/netlify
bun x netlify-cli link
bun x netlify-cli env:set DISCORD_PUBLIC_KEY YOUR_PUBLIC_KEY --scope functions
bun x netlify-cli env:set DISCORD_BOT_TOKEN YOUR_BOT_TOKEN --scope functions

# AWS (SSM parameters named after the project; read on each deploy)
aws ssm put-parameter --name /YOUR_PROJECT/DISCORD_PUBLIC_KEY --type SecureString --value YOUR_PUBLIC_KEY
aws ssm put-parameter --name /YOUR_PROJECT/DISCORD_BOT_TOKEN --type SecureString --value YOUR_BOT_TOKEN
```

To switch providers, `bun add -d @discord0/adapter-vercel` (or `adapter-netlify`, `adapter-aws`) and change the
`deploy` script. Generated files are rebuilt on each deploy; provider project
links inside `.discord0/<provider>` are kept.

After deploying, set the printed `Interactions endpoint` as your application's
Interactions Endpoint URL.

## License

The starter code uses the [MIT License](LICENSE), copyright 2026 Nate Babyak.
