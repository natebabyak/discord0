---
title: Cloudflare Workers
description: Deploy to Cloudflare Workers with @discord0/adapter-cloudflare.
sidebar:
  order: 1
---

`@discord0/adapter-cloudflare` is the default adapter. `discord0 deploy`
bundles your app as a module Worker and uploads it with
[Wrangler](https://developers.cloudflare.com/workers/wrangler/).

```sh
npx discord0 init my-bot # or: --adapter cloudflare
```

## What deploy generates

`.discord0/cloudflare` contains `worker.mjs` and a `wrangler.json` that:

- names the Worker after your `package.json` name,
- enables `nodejs_compat`, which exposes secrets through `process.env`, and
- serves the Worker on its `*.workers.dev` URL.

Workers always deploy live, so `--prod` has no effect. Wrangler asks you to log
in on the first deploy.

## Credentials

```sh
npx wrangler secret put DISCORD_PUBLIC_KEY --name my-bot
npx wrangler secret put DISCORD_BOT_TOKEN --name my-bot
```

Your endpoint is `https://my-bot.<your-subdomain>.workers.dev/interactions`,
which `deploy` prints.

To read bindings explicitly instead of through `process.env`, export the
adapter's `cloudflare()` with a factory. It runs on each request, so cache the
app if you want one Worker isolate to reuse its in-memory rate-limit state.
Across many isolates, pass a shared `rateLimitStore` (see the root README and
[`examples/rate-limit-store`](https://github.com/natebabyak/discord0/tree/main/examples/rate-limit-store)):

```ts
import { cloudflare } from "@discord0/adapter-cloudflare";
import { Discord } from "discord0";

interface Env {
  DISCORD_PUBLIC_KEY: string;
  DISCORD_BOT_TOKEN: string;
}

let app: Discord | undefined;

export default cloudflare<Env>((env) => {
  app ??= new Discord({
    publicKey: env.DISCORD_PUBLIC_KEY,
    token: env.DISCORD_BOT_TOKEN,
  });
  return app;
});
```

## Deferred work

The adapter passes deferred work to the Worker's
[`ctx.waitUntil()`](https://developers.cloudflare.com/workers/runtime-apis/context/#waituntil).

Worker cold starts are typically tens of milliseconds, so the adapter keeps the
global **2000ms** `autoDeferAfterMs` default when you leave it unset. Set
`autoDeferAfterMs` on `new Discord()` to override. See
[Deferred work](/guides/deferred-work/#per-host-defaults).

- **30 seconds after the response.** `waitUntil` extends a request for up to
  30 seconds after the response is sent. Promises still pending after that
  are cancelled. The 30 seconds are shared by all `waitUntil` work in the
  request. Since the app responds when it defers (2 seconds in by default), a
  slow handler has about 32 seconds in total.
- **CPU time.** Workers on the Free plan get 10 ms of CPU time per request;
  Paid plans default to 30 seconds and can raise it to 5 minutes with
  `limits.cpu_ms`. Waiting on `fetch()` and other I/O doesn't count toward CPU
  time, so most handlers that wait on APIs use very little.
  ([Limits](https://developers.cloudflare.com/workers/platform/limits/#cpu-time))
- HTTP-triggered Workers have no wall-clock duration limit of their own.
  ([Limits](https://developers.cloudflare.com/workers/platform/limits/#duration))

For work that takes longer than 30 seconds, send it to
[Cloudflare Queues](https://developers.cloudflare.com/queues/) or
[Workflows](https://developers.cloudflare.com/workflows/) and edit the reply
from there within Discord's 15-minute window.

## Scheduled tasks

Each [scheduled task](/guides/scheduled-tasks/)'s expression becomes a Cron
Trigger in `wrangler.json`, and the Worker's `scheduled()` handler runs every
task on the trigger that fired. Cron Triggers run in UTC, so tasks must use
UTC. Workers Free allows 5 Cron Triggers per account and 10 ms of CPU per run,
which a task that does much work may exceed; Workers Paid allows 1,000. Trigger
changes can take up to 15 minutes to apply.
