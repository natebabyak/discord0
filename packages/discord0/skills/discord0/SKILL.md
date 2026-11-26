---
name: discord0
description: Build, test, debug, and deploy Discord bots with discord0, the Discord application framework that scales to zero on serverless hosts. Use when code imports "discord0" or "@discord0/adapter-*", when a discord0 error code such as [DUPLICATE_COMMAND] appears, or when adding slash commands, components, modals, tasks, or webhooks to a discord0 app.
---

# discord0

discord0 answers Discord **HTTP interactions**. A Discord app built with it is
a `fetch(request)` handler. It has no Gateway connection, so it can't read
messages, track presence, or react to `messageCreate`. Ask the user before you
work around that limit.

The full error reference ships in the package at
`node_modules/discord0/ERRORS.md`. The docs are at https://discord0.babyak.dev,
and https://discord0.babyak.dev/llms-full.txt holds every page in one file.

## Mental model

1. Discord POSTs a signed interaction to `/interactions`. discord0 checks the
   signature (`DISCORD_PUBLIC_KEY`) and routes the interaction to a handler.
2. A handler gets a context `c` and **answers once**. Returning a string or
   message object is the answer. If the handler hasn't answered after
   `autoDeferAfterMs` (2000 ms by default, less on Vercel, Netlify, and AWS),
   discord0 defers it, and the returned value edits the deferred reply.
3. Command definitions live in code, and Discord only knows them after a
   **sync**: `discord0 dev` syncs to the test server on every change, and
   `discord0 deploy` syncs globally. After you change a command's name or
   options, sync before you test in Discord.
4. An adapter (`@discord0/adapter-cloudflare`, `vercel`, `netlify`, `aws`,
   `node`, `bun`) wraps the app for one host. `discord0 deploy` bundles the app
   and writes the host's routes and cron schedules.

## API cheat sheet

```ts
import { ApplicationCommandOptionType, createCustomId, Discord, verifyHmac } from "discord0";

const app = new Discord(); // reads DISCORD_PUBLIC_KEY, DISCORD_BOT_TOKEN

app.command("ping", "Replies with Pong!", () => "Pong!");

app.command(
  {
    name: "roll",
    description: "Roll a die",
    options: [
      { type: ApplicationCommandOptionType.Integer, name: "sides", description: "Sides", required: true },
    ],
  },
  (c) => `You rolled ${1 + Math.floor(Math.random() * c.options.sides)}`,
);

const approve = createCustomId("approve:{id}");
app.component(approve, (c) => c.update(`Approved ${c.params.id}`));
app.modal("feedback", (c) => `Thanks: ${c.text("comment")}`);
app.autocomplete("search", (c) => [{ name: "apple", value: "apple" }]);
app.user("Profile", (c) => `Hi <@${c.interaction.data.target_id}>`);

app.task("standup", "0 13 * * 1-5", (c) => c.send(channelId, "Standup!"));
app.webhook("/webhooks/github", { verify: verifyHmac({ ... }) }, (c) => new Response(null, { status: 202 }));
app.event("APPLICATION_AUTHORIZED", (c) => console.log(c.data.user.username));

app.route("ticket", "Manage tickets", tickets); // sub-app: its "open" command becomes /ticket open
app.onError((error, interaction) => report(error));

export default app; // the entry point must export the app as its default export
```

Context methods: `c.reply`, `c.replyEphemeral`, `c.defer(ephemeral?)`,
`c.editReply`, `c.followUp`, `c.deleteReply`, `c.requireEntitlement(skuId)`,
`c.showModal` (commands and components), and `c.update` and `c.deferUpdate`
(components and modals). Context values: `c.user`, `c.locale`, `c.options`
(commands), `c.params` (components and modals), `c.values` (select menus),
`c.text(id)` (modals), and `c.focused` (autocomplete).

## Rules agents often get wrong

- **Answer once.** Don't both `await c.reply(x)` and `return y`. Change the
  reply later with `c.editReply`, and send more messages with `c.followUp`
  (`ALREADY_ACKNOWLEDGED`).
- **Names are lowercase.** Command and option names must be 1-32 lowercase
  letters, digits, `-`, or `_`, with no spaces. Descriptions are required and
  at most 100 characters.
- **Register sub-app handlers first, then mount.** `app.route()` seals the
  sub-app (`APP_SEALED`). Sub-apps take no constructor options and no hooks.
- **Context menus can't be subcommands.** Mount a sub-app that has them with
  `app.route(subApp)`, with no name.
- **Cron takes five numeric fields.** Names such as `MON` and nicknames such
  as `@daily` aren't accepted. Cloudflare, Vercel, and Netlify reject a
  `timezone` other than UTC. Task names are 1-64 lowercase letters, digits,
  `-`, or `_`.
- **Webhooks need `verify`.** Pass `verifyHmac({...})`, or pass `false`
  deliberately.
- **Custom IDs fit in 100 characters.** Put a database key in the ID, not the
  state itself.
- **Credentials come from env vars.** `DISCORD_PUBLIC_KEY` and
  `DISCORD_BOT_TOKEN` are required. `APPLICATION_ID` is optional, and
  `DISCORD_GUILD_ID` names the dev server. Never hardcode them.

## Verify changes without Discord

```ts
import { createTestClient } from "discord0/testing";

import app from "./index";

const client = createTestClient(app);
const result = await client.command("ticket open", { title: "Help" });
result.reply; // the message the user would see
result.errors; // errors handlers threw; check this first when a reply is missing
```

Run the tests with `npx discord0 test`. The test client builds interactions
from the app's own definitions, so a misspelled command or option fails with
`INVALID_TEST_INPUT`, and the error lists the valid names.

## Debugging an error

Every discord0 error starts with a stable code:

```text
[CODE] what went wrong, with the specific names and values
  Why: the rule behind it
  Fix: what to change
  Docs: .../ERRORS.md#code
```

1. Read the `Fix:` line first. It is often specific to the occurrence, for
   example by listing the valid task names.
2. For more context, open `node_modules/discord0/ERRORS.md` and search for the
   heading `### CODE`.
3. In code, match on `error.code` (thrown errors are `Discord0Error`), not on
   the message text.
4. `[DISCORD_API_ERROR]` errors come from Discord itself. The message lists
   the rejected fields and a hint keyed to Discord's numeric code. 10062 means
   the bot answered too late. 50001 means the bot lacks access: it isn't in the
   server with the `applications.commands` scope, or it can't view the
   channel. 50035 means invalid fields.
5. `[HANDLER_FAILED]` in logs means your handler threw. The original error and
   stack trace follow the message.
