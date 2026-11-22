---
title: Deferred work
description: How slow handlers are deferred, how waitUntil keeps them alive, and the limit on each host.
sidebar:
  order: 3
---

Discord waits only 3 seconds for the first response to an interaction. A
handler that takes longer, such as one that calls another API, has to
acknowledge the interaction first and send its reply later. Discord0 does that
for you, and each adapter keeps the host running until the reply is sent.

## Automatic deferral

When a handler hasn't responded after 2 seconds, the app sends a deferred
response, and Discord shows "_App_ is thinking…". When the handler returns,
its message replaces the loading state.

```ts
app.command("forecast", "Fetches the weather", async () => {
  const response = await fetch("https://api.example.com/forecast");
  const { summary } = await response.json();
  return summary; // Edits the deferred reply if this took over 2 seconds.
});
```

Two options control this:

```ts
const app = new Discord({
  // When to defer, in milliseconds. Must be below 3000. Default: 2000.
  autoDeferAfterMs: 1500,
  // Whether an automatic deferral is ephemeral (visible only to the user
  // who ran the command). Default: true.
  autoDeferEphemeral: false,
});
```

A deferred reply keeps the visibility it was deferred with. With the default
`autoDeferEphemeral: true`, a slow handler's reply is ephemeral even if it
returns a public message; set it to `false` for public replies.

To defer yourself, call `c.defer()` (or `c.defer(true)` for ephemeral) before
the slow work, then return the message or call `c.reply()`. After the first
response you can also call `c.editReply()` and `c.followUp()`.

## How `waitUntil` keeps work alive

The app answers Discord's HTTP request as soon as the interaction is
acknowledged, and the rest of the handler runs afterwards. On serverless hosts,
a function can be frozen or stopped once it has returned its response, so the
app passes the unfinished work to the host's `waitUntil`, which keeps the
function alive until that work settles. Adapters wire this up for you:

| Adapter    | How deferred work is kept alive                                                          |
| ---------- | ---------------------------------------------------------------------------------------- |
| Cloudflare | `ctx.waitUntil()` from the Worker's execution context                                    |
| Vercel     | `waitUntil()` from `@vercel/functions`                                                   |
| Netlify    | `context.waitUntil()` from the function's context                                        |
| AWS        | The handler streams the response, then waits for every pending promise before it returns |
| Node.js    | The process keeps running; graceful shutdown waits for pending work                      |
| Bun        | The process keeps running; graceful shutdown waits for pending work                      |

Errors in deferred work are logged with `console.error`, and the app edits the
reply to an error message when it can.

If you call `app.fetch` from your own server code, pass an execution context so
deferred work isn't dropped:

```ts
app.fetch(request, { waitUntil: (promise) => keepAlive(promise) });
```

## Limits

Two limits apply to every handler:

- **Discord's 15 minutes.** Interaction tokens are valid for 15 minutes, so
  replies, edits, and follow-ups must be sent within 15 minutes of the
  interaction.
  ([Discord docs](https://docs.discord.com/developers/interactions/receiving-and-responding#followup-messages))
- **Your host's limit**, which is often shorter:

| Adapter                                     | How long deferred work can run                                                                 |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| [Cloudflare Workers](/adapters/cloudflare/) | 30 seconds after the response is sent, plus CPU time limits                                    |
| [Vercel Functions](/adapters/vercel/)       | Until the function's maximum duration: 300 seconds by default, up to 800 on Pro and Enterprise |
| [Netlify Functions](/adapters/netlify/)     | 60 seconds in total, including the response                                                    |
| [AWS Lambda](/adapters/aws/)                | Until the function timeout: 60 seconds in the generated config                                 |
| [Node.js](/adapters/node/)                  | No host limit; shutdown waits for pending work                                                 |
| [Bun](/adapters/bun/)                       | No host limit; shutdown waits for pending work                                                 |

Work that runs past the host's limit is cancelled, and the user is left with
the loading state. For longer jobs, acknowledge the
interaction, hand the job to a queue or background worker on your host, and
have that worker edit the reply through Discord's webhook endpoints within 15
minutes.

Each adapter's page links to the provider's current documentation, since
provider limits change.
