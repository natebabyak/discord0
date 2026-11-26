---
title: About discord0
description: What discord0 is, and why it's built around agent-first docs, a high-level API, a flexible design, and type safety throughout.
sidebar:
  label: About
  order: 0
---

discord0 is the Discord application framework that scales to zero.

A discord0 app answers Discord's
[HTTP interactions](https://discord.com/developers/docs/interactions/overview)
instead of holding a Gateway connection open. The app is a `fetch(request)`
handler, so it runs on serverless hosts such as Cloudflare Workers, Vercel,
Netlify, and AWS Lambda, or on a Node.js or Bun server. On a serverless host
nothing runs between requests, so an idle app costs nothing.

One `Discord` instance routes everything the app handles:

- Slash commands, user and message context menus, and autocomplete
- Message components and modals, routed by custom ID
- Scheduled tasks, which each adapter turns into the host's cron triggers
- Webhooks from outside APIs, and Discord's webhook events, such as app
  installs and entitlements

The `discord0` CLI creates a project, runs it locally with hot reload and an
HTTPS tunnel, syncs your commands with Discord, and deploys to your host.

```ts title="src/index.ts"
import { Discord } from "discord0";

const app = new Discord();

app.command("ping", "Replies with Pong!", () => "Pong!");
app.component("approve:{id}", (c) => c.update(`Approved ${c.params.id}`));

export default app;
```

Without a Gateway connection, an app can't read messages, track presence, or
react to events such as a new message. If your app needs those, use a Gateway
library instead.

## Why it's built this way

### Agent-first docs

Coding agents write a lot of Discord apps, so discord0 is documented for them
as much as for people. Everything an agent needs ships with the package and
works offline:

- A primer at `node_modules/discord0/skills/discord0/SKILL.md`, and an
  `AGENTS.md` in every new project that points to it.
- Editor hover docs, with examples, on every export.
- Errors that start with a stable code and say what went wrong, why, and how
  to fix it, with every code explained in `ERRORS.md`.
- [`discord0/testing`](/guides/testing/), which runs the app the way Discord
  would, so an agent can check a change without Discord or a network.
- [`/llms.txt`](/llms.txt) and [`/llms-full.txt`](/llms-full.txt) for loading
  these docs into a model's context.

[AI agents](/guides/ai-agents/) covers each of these.

### A high-level API

A handler says what the app does, not how to talk to Discord. Return a string
to reply. Signature verification, interaction responses, and command
registration happen for you. A handler that's still running near Discord's
three-second deadline is [deferred](/guides/deferred-work/) automatically, and
the adapter keeps the host alive until the reply is sent.

### A flexible design

The framework doesn't decide where or how your app runs:

- The same handlers run on six hosts. [Switching
  adapters](/guides/switching-adapters/) changes one import in
  `discord0.config.ts`.
- A feature can live in its own file as a sub-app, mounted with
  [`app.route()`](/guides/features/).
- `beforeHandle`, `afterHandle`, and `onError` hooks wrap every handler.
- Credentials, webhook verification, and the rate limit store can be replaced
  with your own.

### Type safety throughout

Types come from your own definitions, so the compiler catches mistakes before
Discord does:

- `c.options` is typed from the command's options, including which ones are
  required.
- `c.params` is typed from the custom ID template, such as `{id}` in
  `approve:{id}`.
- Event handlers get the payload for the event type they register.
- Discord's API types are re-exported, and its full OpenAPI types are available
  from `discord0/openapi`.

## Status

discord0 is in alpha. APIs can change between releases without notice.

Ready to build? Start with the [quick start](/start/quick-start/).
