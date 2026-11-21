# @discord0/adapter-cloudflare

Serve a [discord0](../discord0) app from a Cloudflare module Worker.

```sh
bun add -d @discord0/adapter-cloudflare
bunx discord0 deploy cloudflare
```

`discord0 deploy cloudflare` bundles your app into `.discord0/cloudflare` with a
`wrangler.json` that enables `nodejs_compat` (so bindings appear on
`process.env`) and runs `bun x wrangler deploy`. Workers always deploy live.

Set secrets with `bun x wrangler secret put DISCORD_PUBLIC_KEY` and
`DISCORD_BOT_TOKEN` from the generated directory, or in the dashboard.

In an existing Worker project:

```ts
import { cloudflare } from "@discord0/adapter-cloudflare";

import app from "./src/index";

export default cloudflare(app);
```

Pass a factory, `cloudflare((env) => new Discord({ publicKey: env.KEY }))`, to
build the app from explicit bindings. It runs for every request, so cache the
app yourself to share rate limits within an isolate.
