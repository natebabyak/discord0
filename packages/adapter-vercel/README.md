# @discord0/adapter-vercel

Serve a [discord0](../discord0) app from a Vercel Function.

```sh
bun add -d @discord0/adapter-vercel
bunx discord0 deploy vercel --prod
```

`discord0 deploy vercel` bundles your app into
`.discord0/vercel/api/interactions.mjs` for Node.js 22, adds a rewrite from
`/interactions`, and runs `bun x vercel deploy`. Deployments are previews unless
you pass `--prod`. Deferred replies stay alive with `waitUntil` from
`@vercel/functions`.

Set secrets with `bun x vercel env add DISCORD_PUBLIC_KEY production` (and
`DISCORD_BOT_TOKEN`) after `bun x vercel link` in the generated directory.

In an existing Vercel project, create `api/interactions.ts` and rewrite
`/interactions` to `/api/interactions`:

```ts
import { vercel } from "@discord0/adapter-vercel";

import app from "../src/index";

export default vercel(app);
```
