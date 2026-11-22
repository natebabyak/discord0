---
title: Vercel Functions
description: Deploy to Vercel Functions with @discord0/adapter-vercel.
sidebar:
  order: 2
---

`@discord0/adapter-vercel` deploys your app as a Vercel Function with the
[Vercel CLI](https://vercel.com/docs/cli).

```sh
npx discord0 init my-bot --adapter vercel
```

## What deploy generates

`.discord0/vercel` contains `api/interactions.mjs`, a `package.json` that
depends on `@vercel/functions` and pins Node.js 22, and a `vercel.json` that
rewrites `/interactions` to the function.

The Vercel CLI asks you to log in and link a project on the first deploy.
Deploys are previews unless you pass `--prod`:

```sh
npx discord0 deploy --prod
```

Use the production domain for your Interactions Endpoint URL. Preview URLs
change with each deploy and may be behind
[Deployment Protection](https://vercel.com/docs/deployment-protection), which
would block Discord's requests.

## Credentials

Add `DISCORD_PUBLIC_KEY` and `DISCORD_BOT_TOKEN` in **Project Settings →
Environment Variables**, or from `.discord0/vercel`:

```sh
cd .discord0/vercel
npx vercel env add DISCORD_PUBLIC_KEY production
npx vercel env add DISCORD_BOT_TOKEN production
```

Variables apply to new deployments, so deploy again after adding them.

## Deferred work

The adapter passes deferred work to
[`waitUntil()` from `@vercel/functions`](https://vercel.com/docs/functions/functions-api-reference/vercel-functions-package#waituntil).

When you leave `autoDeferAfterMs` unset, the adapter defaults it to **1000ms**
so cold starts (~0.7–1.6s before the handler) still leave room inside Discord's
3-second acknowledgement window. Set `autoDeferAfterMs` on `new Discord()` to
override. See [Deferred work](/guides/deferred-work/#per-host-defaults).

- **The function's maximum duration.** Promises passed to `waitUntil` share
  the function's timeout, and are cancelled if the function times out.
- With [fluid compute](https://vercel.com/docs/fluid-compute), on by default,
  the default maximum duration is 300 seconds on every plan. Hobby can't raise
  it; Pro and Enterprise can raise it to 800 seconds.
  ([Duration limits](https://vercel.com/docs/functions/configuring-functions/duration#duration-limits))
- `deploy` rewrites `vercel.json` each time, so set a longer duration as the
  project default in **Project Settings → Functions** rather than in the
  generated file.

## Scheduled tasks

Each [scheduled task](/guides/scheduled-tasks/) becomes a Cron Job in
`vercel.json` that calls `api/tasks.mjs`. Set `CRON_SECRET` in the project:
Vercel sends it with each cron request, and the route refuses requests without
it. Cron Jobs run in UTC, on production deployments only. Hobby allows only
schedules that run at most once a day, and runs them anywhere within the
scheduled hour.
