---
title: Switching adapters
description: Move an app to another host by changing one import.
sidebar:
  order: 2
---

An adapter connects your app to a host. Your handlers stay the same on every
host. Only `discord0.config.ts` changes.

| Adapter                        | Host                                                    | `init --adapter`       |
| ------------------------------ | ------------------------------------------------------- | ---------------------- |
| `@discord0/adapter-cloudflare` | [Cloudflare Workers](/adapters/cloudflare/)             | `cloudflare` (default) |
| `@discord0/adapter-vercel`     | [Vercel Functions](/adapters/vercel/)                   | `vercel`               |
| `@discord0/adapter-netlify`    | [Netlify Functions](/adapters/netlify/)                 | `netlify`              |
| `@discord0/adapter-aws`        | [AWS Lambda](/adapters/aws/) with a Function URL        | `aws`                  |
| `@discord0/adapter-node`       | [A Node.js server](/adapters/node/) you run yourself    | `node`                 |
| `@discord0/adapter-bun`        | [A `Bun.serve` server](/adapters/bun/) you run yourself | `bun`                  |

## Switch an existing project

1. Install the new adapter as a dev dependency:

   ```sh
   npm install -D @discord0/adapter-vercel
   ```

2. Import it in `discord0.config.ts` instead of the old one:

   ```ts title="discord0.config.ts"
   import adapter from "@discord0/adapter-vercel";
   import { defineConfig } from "discord0";

   export default defineConfig({
     adapter: adapter(),
     guild: process.env.DISCORD_GUILD_ID,
   });
   ```

3. Remove the old adapter if you no longer need it:

   ```sh
   npm uninstall @discord0/adapter-cloudflare
   ```

4. Set your credentials with the new provider, deploy, and update the
   **Interactions Endpoint URL** in the Developer Portal. If the app handles
   [webhook events](/guides/events/), update the Webhook Events URL too.
   [Deploy](/start/deploy/) covers each host.

If your handlers run for more than a few seconds, check the new host's
[deferred-work limit](/guides/deferred-work/) before you switch.

## Deploy to another host once

To try a host without changing the config, pass its name to `deploy`:

```sh
npm install -D @discord0/adapter-netlify
npx discord0 deploy netlify
```

`deploy <name>` loads `@discord0/adapter-<name>` from your project's
`node_modules`, so install the adapter first.
