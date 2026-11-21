# @discord0/adapter-netlify

Serve a [discord0](../discord0) app from a Netlify Function.

```sh
bun add -d @discord0/adapter-netlify
bunx discord0 deploy netlify --prod
```

`discord0 deploy netlify` bundles your app into
`.discord0/netlify/functions/interactions.mjs`, routed at `/interactions`, and
runs `bun x netlify-cli deploy`. Deployments are drafts unless you pass `--prod`.
Deferred replies stay alive through the invocation context's `waitUntil`.

Set secrets with
`bun x netlify-cli env:set DISCORD_PUBLIC_KEY … --scope functions` (and
`DISCORD_BOT_TOKEN`) after `bun x netlify-cli link` in the generated directory.

In an existing Netlify project:

```ts
// netlify/functions/interactions.ts
import { netlify } from "@discord0/adapter-netlify";

import app from "../../src/index";

export default netlify(app);
export const config = { path: "/interactions" };
```
