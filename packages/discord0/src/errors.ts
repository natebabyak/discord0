/**
 * Every error discord0 throws or logs has a stable code from this catalog.
 * The catalog is the single source of truth: `ERRORS.md` (shipped with the
 * package) and the docs site's error reference are generated from it by
 * `bun run errors:docs`, and a test fails when they drift.
 *
 * A message reads, in order: what went wrong (with the specifics), why
 * discord0 or Discord rejects it, how to fix it, and where to read more:
 *
 * ```text
 * [DUPLICATE_COMMAND] Duplicate command: /ban
 *   Why: Discord identifies a command by its name and type, so ...
 *   Fix: Rename one of them, or ...
 *   Docs: https://github.com/natebabyak/discord0/blob/main/packages/discord0/ERRORS.md#duplicate_command
 * ```
 */

/**
 * Metadata for one error code in {@link errorCatalog}.
 *
 * @see [Error reference](https://discord0.babyak.dev/reference/errors/)
 */
export interface ErrorInfo {
  /** The area of the API the error belongs to, which groups it in the docs. */
  readonly area: ErrorArea;
  /** One line: what the developer sees, in general terms. */
  readonly summary: string;
  /** Why discord0 or Discord rejects it. */
  readonly why: string;
  /** What to change. Specific errors may override it with a sharper fix. */
  readonly fix: string;
  /** A short TypeScript snippet showing the fix, for the docs only. */
  readonly example?: string;
}

/**
 * Functional area used to group error codes in {@link errorCatalog}.
 *
 * @see [Error reference](https://discord0.babyak.dev/reference/errors/)
 */
export type ErrorArea =
  | "App setup"
  | "Commands"
  | "Sub-apps"
  | "Components and modals"
  | "Responding to interactions"
  | "Scheduled tasks"
  | "Webhooks and events"
  | "Credentials and REST"
  | "Deploy and CLI"
  | "Testing"
  | "Runtime logs";

/** Where the generated error reference lives on GitHub. */
export const errorsDocsUrl =
  "https://github.com/natebabyak/discord0/blob/main/packages/discord0/ERRORS.md";

/**
 * Catalog of every discord0 error code with its area, summary, explanation,
 * fix, and optional example.
 *
 * @example
 * ```ts
 * import { errorCatalog } from "discord0";
 *
 * console.log(errorCatalog.DUPLICATE_COMMAND.fix);
 * ```
 *
 * @see [Error reference](https://discord0.babyak.dev/reference/errors/)
 */
export const errorCatalog = {
  // App setup
  INVALID_APP_OPTION: {
    area: "App setup",
    summary: "An option passed to `new Discord()` is out of range.",
    why: "discord0 checks options when the app is built, so a bad value fails at startup rather than on the first interaction.",
    fix: "Correct the option named in the message. `autoDeferAfterMs` must be from 0 to 2999, since Discord drops interactions that aren't answered within 3 seconds.",
    example: `new Discord({ autoDeferAfterMs: 2000 });`,
  },
  APP_SEALED: {
    area: "App setup",
    summary: "A handler was registered on a sub-app after it was mounted.",
    why: "`app.route()` copies a sub-app's commands, components, tasks, and webhooks when it mounts it. Later registrations would be silently lost, so the sub-app is sealed instead.",
    fix: "Register every handler on the sub-app before passing it to `app.route()`, and mount inner sub-apps before outer ones.",
    example: `const tickets = new Discord().command("open", "Open a ticket", () => "Opened");
app.route("ticket", "Manage tickets", tickets); // mount last`,
  },

  // Commands
  INVALID_COMMAND_NAME: {
    area: "Commands",
    summary:
      "A command, subcommand, or group name breaks Discord's naming rules.",
    why: "Discord rejects slash command names that aren't 1-32 lowercase letters, digits, `-`, or `_`, and the whole sync fails.",
    fix: 'Rename it to lowercase without spaces, such as `"open-ticket"`. Show a different name per language with `name_localizations`.',
  },
  INVALID_DESCRIPTION: {
    area: "Commands",
    summary:
      "A slash command or subcommand is missing its description, or it is too long.",
    why: "Discord requires every slash command, subcommand, and group to have a description of 1-100 characters.",
    fix: "Pass a description as the second argument, or as `description` in the config object.",
    example: `app.command("ping", "Replies with Pong!", () => "Pong!");`,
  },
  DUPLICATE_COMMAND: {
    area: "Commands",
    summary: "Two commands of the same type share a name.",
    why: "Discord identifies a command by its name and type, so the second definition would replace the first when commands sync.",
    fix: "Rename one of them, or move one into a sub-app mounted with `app.route()` so it becomes a subcommand.",
  },
  TOO_MANY_COMMANDS: {
    area: "Commands",
    summary: "The app defines more commands of one type than Discord allows.",
    why: "Discord allows 100 slash commands, 15 user commands, and 15 message commands per app.",
    fix: "Group related slash commands into sub-apps with `app.route()`. Each mount counts as one command and can hold 25 subcommands or groups.",
  },
  TOO_MANY_SUBCOMMANDS: {
    area: "Commands",
    summary: "A command or group has more than 25 subcommands and groups.",
    why: "Discord allows at most 25 options, including subcommands and groups, on each level of a command.",
    fix: "Split the sub-app into groups by mounting smaller sub-apps inside it with `route()`.",
  },
  EMPTY_COMMAND_GROUP: {
    area: "Commands",
    summary: "A mounted sub-app has no slash commands.",
    why: "Mounting with a name turns the sub-app's commands into subcommands, and Discord rejects a command with no subcommands.",
    fix: "Register at least one `command()` on the sub-app before mounting it, or mount it without a name: `app.route(subApp)`.",
  },
  COMMAND_TOO_DEEP: {
    area: "Commands",
    summary: "Commands nest deeper than command → group → subcommand.",
    why: "Discord supports at most two levels below a command: a group and its subcommands.",
    fix: "Flatten the tree. Mount sub-apps at most twice deep, and don't put Subcommand options in `options` yourself; mount a sub-app instead.",
  },
  SUBCOMMAND_FIELD: {
    area: "Commands",
    summary: "A subcommand sets a field only top-level commands support.",
    why: "Fields such as `default_member_permissions`, `contexts`, and `nsfw` apply to a whole top-level command, so Discord ignores or rejects them on subcommands.",
    fix: "Set the field on the mount instead.",
    example: `app.route(
  { name: "mod", description: "Moderation", default_member_permissions: "8" },
  moderation,
);`,
  },
  COMMAND_TOO_LARGE: {
    area: "Commands",
    summary:
      "A command's names, descriptions, and choices exceed 8000 characters.",
    why: "Discord caps each top-level command, counting all its subcommands, options, choices, and localizations, at 8000 characters.",
    fix: "Shorten descriptions, move choices to autocomplete, or split the command into several top-level commands.",
  },
  DUPLICATE_AUTOCOMPLETE: {
    area: "Commands",
    summary: "Two autocomplete handlers target the same command.",
    why: "Each command path gets one autocomplete handler, which answers for every option of that command.",
    fix: "Keep one handler and branch on `c.focused?.name` to answer for each option.",
    example: `app.autocomplete("ticket open", (c) =>
  c.focused?.name === "team" ? teams : priorities,
);`,
  },
  INVALID_COMMAND_OPTIONS: {
    area: "Commands",
    summary: "An interaction's options don't match the command's definition.",
    why: "The command registered with Discord differs from the one in your code, usually because commands haven't been synced since the definition changed. discord0 rejects the interaction rather than hand your handler bad data.",
    fix: "Sync commands again with `discord0 sync` (or restart `discord0 dev`). Until then, users see the generic `messages.error` reply.",
  },

  // Sub-apps
  INVALID_MOUNT: {
    area: "Sub-apps",
    summary: "`app.route()` was called with something it can't mount.",
    why: "`route()` takes a sub-app built with `new Discord()`, optionally after a name and description or a config object. A sub-app takes its options from its own commands.",
    fix: "Pass the sub-app as the last argument, don't mount an app into itself, and leave `options` and `type` off the mount config.",
    example: `app.route("ticket", "Manage tickets", tickets);
app.route(misc); // no name: its commands stay top-level`,
  },
  SUB_APP_CONFIGURED: {
    area: "Sub-apps",
    summary: "A sub-app has constructor options or lifecycle hooks.",
    why: "Only the main app serves requests, so options such as `publicKey` and hooks such as `onError` on a sub-app would never run.",
    fix: "Create sub-apps with `new Discord()` and no options, and set `beforeHandle`, `afterHandle`, and `onError` on the main app.",
  },
  MOUNT_CONTEXT_MENU: {
    area: "Sub-apps",
    summary: "A sub-app with context menu commands was mounted under a name.",
    why: "Discord doesn't allow user and message commands as subcommands.",
    fix: "Mount it without a name, `app.route(subApp)`, or move the context menu commands to the main app.",
  },

  // Components and modals
  INVALID_CUSTOM_ID_TEMPLATE: {
    area: "Components and modals",
    summary: "A custom ID template such as `approve:{id}` is malformed.",
    why: "Templates are `:`-separated literal and `{param}` segments. Each segment must be non-empty, parameter names must be unique, and the template must fit in Discord's 100-character custom ID.",
    fix: 'Fix the template named in the message. A template with no `{param}` is just an ID: register the exact string instead, such as `"refresh"`.',
    example: `app.component("approve:{id}", (c) => c.update(\`Approved \${c.params.id}\`));`,
  },
  INVALID_CUSTOM_ID: {
    area: "Components and modals",
    summary: "`CustomId.id()` got parameters it can't encode.",
    why: "Every parameter needs a non-empty value without `:`, the separator, and the result must fit in Discord's 100 characters.",
    fix: "Pass every parameter, encode values that may contain `:` (for example with `encodeURIComponent`), and keep values short: store large state elsewhere and put its key in the ID.",
  },
  DUPLICATE_HANDLER: {
    area: "Components and modals",
    summary: "Two component or modal handlers claim the same custom ID.",
    why: "discord0 routes each incoming custom ID to exactly one handler; with two candidates the choice would be arbitrary.",
    fix: "Give each handler its own custom ID or template. Templates overlap when one ID could match both, such as `vote:{id}` and `vote:{choice}`; add a distinct literal segment, such as `vote:up:{id}`.",
  },
  INVALID_COMPONENT: {
    area: "Components and modals",
    summary: "A message component or modal breaks Discord's component rules.",
    why: "Discord rejects the whole message when one component is invalid, and its error is hard to trace back. discord0 checks components before sending them so the message names the exact field.",
    fix: "Correct the component field named in the message. Components v2 messages (with `MessageFlags.IsComponentsV2`) can't also set `content`, `embeds`, `poll`, or stickers.",
  },

  // Responding to interactions
  ALREADY_ACKNOWLEDGED: {
    area: "Responding to interactions",
    summary: "A handler replied to an interaction twice.",
    why: "Discord accepts exactly one initial response per interaction. Later messages must edit the reply or send follow-ups.",
    fix: "Use `c.editReply()` to change the reply, or `c.followUp()` to send another message. Returning a value from a handler also replies, so don't both `await c.reply()` and return a string.",
    example: `app.command("slow", "Slow command", async (c) => {
  await c.defer();
  await c.editReply(await work());
});`,
  },
  NOT_ACKNOWLEDGED: {
    area: "Responding to interactions",
    summary:
      "A handler edited or followed up on an interaction it hasn't answered.",
    why: "Edits and follow-ups act on the original response, which doesn't exist until the interaction is acknowledged with a message.",
    fix: "Call `c.reply()` or `c.defer()` first. After `c.showModal()`, answer from the modal's handler instead.",
  },
  EPHEMERAL_MISMATCH: {
    area: "Responding to interactions",
    summary: "A deferred public reply was finished as ephemeral.",
    why: "Discord fixes a reply's visibility when it is deferred, so a later reply can't change it.",
    fix: "Defer with the visibility you need, `c.defer(true)` for ephemeral, or send the private message as an ephemeral follow-up.",
  },
  MODAL_WITHOUT_MESSAGE: {
    area: "Responding to interactions",
    summary:
      "`update()` or `deferUpdate()` was called on a modal not opened from a message.",
    why: "Only a modal opened from a message component has a message to update. A modal opened from a slash command has none.",
    fix: "Check `c.interaction.message` first, or `c.reply()` instead.",
  },
  INVALID_AUTOCOMPLETE_CHOICES: {
    area: "Responding to interactions",
    summary: "Autocomplete choices break Discord's rules.",
    why: "Discord shows at most 25 choices, and every choice in one response must have the option's type: all strings or all finite numbers.",
    fix: "Return at most 25 choices with `.slice(0, 25)`, and give every choice a value of the option's type.",
  },

  // Scheduled tasks
  INVALID_TASK: {
    area: "Scheduled tasks",
    summary: "A task's name or handler is invalid.",
    why: "Task names become host resource names (Cloudflare Cron Triggers, EventBridge schedules, Netlify functions), so they're limited to 1-64 lowercase letters, digits, `-`, and `_`.",
    fix: "Use a name such as `daily-digest`, and pass a handler function as the last argument.",
    example: `app.task("daily-digest", "0 9 * * *", (c) => c.send(channelId, "Digest"));`,
  },
  INVALID_CRON: {
    area: "Scheduled tasks",
    summary: "A task's cron expression uses syntax not every host supports.",
    why: "discord0 deploys the same schedule to six hosts, so it accepts only what they all share: five fields of numbers, `*`, lists, ranges, and steps. Days of the week run from 0 (Sunday) to 6.",
    fix: "Rewrite names such as `MON` as numbers (`1`), and `@daily` as `0 0 * * *`. `L`, `W`, `#`, and `?` have no portable equivalent.",
  },
  INVALID_TIMEZONE: {
    area: "Scheduled tasks",
    summary: "A task's `timezone` isn't an IANA time zone.",
    why: "Hosts that honor time zones need a name from the IANA database; abbreviations such as `EST` are ambiguous.",
    fix: 'Use a name such as `"America/Toronto"`, or leave `timezone` off for UTC.',
  },
  DUPLICATE_TASK: {
    area: "Scheduled tasks",
    summary: "Two tasks share a name.",
    why: "A task's name identifies its schedule on the host and in `discord0 task <name>`.",
    fix: "Rename one task. Tasks in sub-apps share the main app's namespace.",
  },
  UNKNOWN_TASK: {
    area: "Scheduled tasks",
    summary: "A task was run by a name the app doesn't define.",
    why: "`runTask()`, `discord0 task`, and host schedules look tasks up by name.",
    fix: "Check the spelling against the names listed in the message. After renaming a task, deploy again so the host's schedule uses the new name.",
  },
  NO_SCHEDULED_TASK: {
    area: "Scheduled tasks",
    summary: "The host fired a schedule the deployed app has no task for.",
    why: "The host's schedules come from the last deploy. A task removed or rescheduled in code still fires until you deploy again.",
    fix: "Run `discord0 deploy` so the host's schedules match `app.task()` again.",
  },
  TASKS_UNSUPPORTED: {
    area: "Scheduled tasks",
    summary: "The adapter can't run the app's scheduled tasks as written.",
    why: "Each host has its own scheduler. Some can't run tasks at all, some schedule in UTC only, and EventBridge can't combine a day of the month with a day of the week.",
    fix: "Follow the fix in the message, or deploy with an adapter whose scheduler supports the task: aws, node, and bun honor time zones.",
  },

  // Webhooks and events
  INVALID_WEBHOOK: {
    area: "Webhooks and events",
    summary: "An `app.webhook()` route has an invalid path or options.",
    why: "Webhook paths are routed by the host as exact URLs, so they must be absolute, without a trailing slash, query, `.` or `..` segments.",
    fix: 'Use a path such as `"/webhooks/github"`, HTTP methods such as `["POST"]`, and a positive `maxBodyBytes`.',
  },
  WEBHOOK_NEEDS_VERIFY: {
    area: "Webhooks and events",
    summary: "A webhook route has no `verify` option.",
    why: "A webhook URL is public, so anyone can post to it. `verify` is required so that skipping verification is a visible choice.",
    fix: "Pass `verify: verifyHmac({ ... })` or your own check. Pass `verify: false` only for a source that can't sign requests.",
    example: `app.webhook(
  "/webhooks/github",
  {
    verify: verifyHmac({
      secret: () => process.env.GITHUB_WEBHOOK_SECRET,
      header: "x-hub-signature-256",
      prefix: "sha256=",
    }),
  },
  (c) => new Response(null, { status: 202 }),
);`,
  },
  PATH_CONFLICT: {
    area: "Webhooks and events",
    summary:
      "A webhook or events path collides with another route or a path the host reserves.",
    why: "Each URL can reach one route. `/interactions` takes only Discord's signed interactions, `/events` takes `app.event()` webhook events, and some hosts reserve paths such as `/api` (Vercel) and `/.netlify` (Netlify).",
    fix: "Choose another path, such as `/webhooks/<service>`, or move the events endpoint with `new Discord({ eventsPath })`.",
  },
  MISSING_HANDLER: {
    area: "Webhooks and events",
    summary:
      "`app.event()` or `app.webhook()` was called without a handler function.",
    why: "Each route needs a function to run when it's called.",
    fix: "Pass the handler as the last argument.",
  },
  INVALID_EVENT_TYPE: {
    area: "Webhooks and events",
    summary:
      "`app.event()` got an event type that isn't Discord's name for one.",
    why: "Discord names webhook events in SCREAMING_SNAKE_CASE, and discord0 enables exactly these names in the Developer Portal instructions.",
    fix: 'Use Discord\'s name, such as `"APPLICATION_AUTHORIZED"` or `"ENTITLEMENT_CREATE"`.',
  },
  INVALID_EVENT_BODY: {
    area: "Webhooks and events",
    summary:
      "`app.dispatchEvent()` got a body that isn't a Discord webhook event.",
    why: "`dispatchEvent()` expects the parsed JSON Discord posts to the events URL: `{ version, application_id, type, event }`.",
    fix: "Pass the whole event body. In tests, build one with `discord0/testing`.",
  },
  INVALID_WEBHOOK_URL: {
    area: "Webhooks and events",
    summary: "A Discord webhook to post to isn't a webhook URL.",
    why: "Posting through a webhook needs its ID and token, which discord0 reads from the URL.",
    fix: "Pass the URL Discord shows under Integrations → Webhooks, `https://discord.com/api/webhooks/<id>/<token>`, or `{ id, token }`.",
  },

  // Credentials and REST
  MISSING_PUBLIC_KEY: {
    area: "Credentials and REST",
    summary: "The app received a request before it had a public key.",
    why: "Discord signs every interaction with your application's Ed25519 key, and discord0 must check the signature before trusting the request.",
    fix: "Set `DISCORD_PUBLIC_KEY` (Developer Portal → General Information → Public Key) in `.env` and in the host's environment, or pass `publicKey` to `new Discord()`.",
  },
  INVALID_PUBLIC_KEY: {
    area: "Credentials and REST",
    summary: "The public key isn't a 64-character hex string.",
    why: "An Ed25519 public key is 32 bytes, which the Developer Portal shows as 64 hex characters.",
    fix: "Copy the Public Key from Developer Portal → General Information again; don't use the bot token or client secret.",
  },
  MISSING_BOT_TOKEN: {
    area: "Credentials and REST",
    summary: "A command sync ran without a bot token.",
    why: "Registering commands is a REST call that Discord authorizes with the bot token.",
    fix: "Set `DISCORD_BOT_TOKEN` (Developer Portal → Bot → Reset Token) in `.env`, or skip syncing with `--no-sync`.",
  },
  APPLICATION_NOT_FOUND: {
    area: "Credentials and REST",
    summary:
      "discord0 couldn't look up which application the bot token belongs to.",
    why: "Command sync needs the application ID. Without `APPLICATION_ID`, discord0 asks Discord for it with the token, which failed.",
    fix: "Set `APPLICATION_ID` (Developer Portal → General Information → Application ID), and check that `DISCORD_BOT_TOKEN` is current.",
  },
  INVALID_REST_REQUEST: {
    area: "Credentials and REST",
    summary: "A REST request targeted a URL outside Discord's API.",
    why: "The REST client attaches the bot token to requests, so it refuses any URL other than `https://discord.com/api/v10`.",
    fix: "Call Discord's API through `c.rest` or the paths in `discord0/openapi`. Use `fetch` for other services.",
  },
  INVALID_REST_OPTION: {
    area: "Credentials and REST",
    summary: "A REST, rate limit, or request limit option is out of range.",
    why: "These limits must be positive, finite numbers for requests to be checked and scheduled.",
    fix: "Correct the option named in the message, or leave it unset for the default.",
  },
  RATE_LIMIT_STORE_FAILED: {
    area: "Credentials and REST",
    summary:
      "The shared rate-limit store failed to record a request's outcome.",
    why: "Discord may already have applied the request, so its response is still returned to the caller.",
    fix: "Check whether the configured rate-limit store is reachable and can write its state.",
  },
  DISCORD_API_ERROR: {
    area: "Credentials and REST",
    summary: "Discord's API rejected a request.",
    why: "Discord returned an HTTP error. The error's `status`, `code`, and `errors` say which; the message adds a likely fix for common codes.",
    fix: "Read the hint in the message. 401: reset the bot token. 403 or 50001: invite the bot with the `bot` and `applications.commands` scopes. 50035: fix the fields listed in the message. 10062: answer within 3 seconds or let discord0 defer.",
  },

  // Deploy and CLI
  INVALID_CONFIG: {
    area: "Deploy and CLI",
    summary: "`discord0.config.ts` has an invalid setting.",
    why: "The CLI validates the config before building, so a typo fails fast instead of deploying with the wrong settings.",
    fix: "Correct the setting named in the message. Valid options are `entry`, `adapter`, `guild`, and `sync`.",
    example: `import adapter from "@discord0/adapter-cloudflare";
import { defineConfig } from "discord0";

export default defineConfig({
  adapter: adapter(),
  guild: process.env.DISCORD_GUILD_ID,
});`,
  },
  GUILD_REQUIRED: {
    area: "Deploy and CLI",
    summary: "A guild sync was requested without a server ID.",
    why: "Syncing to one server, which updates instantly, needs that server's ID.",
    fix: "Pass `--guild <id>`, set `DISCORD_GUILD_ID` in `.env`, or set `guild` in `discord0.config.ts`. Copy the ID with Developer Mode on: right-click the server → Copy Server ID.",
  },
  ADAPTER_REQUIRED: {
    area: "Deploy and CLI",
    summary: "`discord0 deploy` doesn't know which host to deploy to.",
    why: "Each host needs its own bundle and provider CLI.",
    fix: "Pass the adapter, `discord0 deploy cloudflare`, or set `adapter` in `discord0.config.ts`.",
  },
  ADAPTER_NOT_FOUND: {
    area: "Deploy and CLI",
    summary: "The adapter package isn't installed.",
    why: "`discord0 deploy <name>` loads `@discord0/adapter-<name>` from the project's dependencies.",
    fix: "Install the package with the command in the message.",
  },
  INVALID_ADAPTER: {
    area: "Deploy and CLI",
    summary: "The configured adapter isn't a discord0 adapter.",
    why: "`adapter` in `discord0.config.ts` must be the object an adapter package's default export returns.",
    fix: "Call the adapter: `adapter: cloudflare()`, not `adapter: cloudflare`.",
  },
  INVALID_ENTRY: {
    area: "Deploy and CLI",
    summary:
      "The entry point is missing, or doesn't `export default` a Discord app.",
    why: "The CLI imports the entry point to read its commands, tasks, and webhooks, and the host calls its `fetch`.",
    fix: "Point `entry` (default `src/index.ts`) at the file that ends with `export default app`, where `app = new Discord()`.",
  },
  APP_LOAD_FAILED: {
    area: "Deploy and CLI",
    summary: "The entry point threw while the CLI loaded it.",
    why: "Before building, the CLI runs the entry point to read its tasks, webhooks, and events, so top-level code runs then too.",
    fix: "Read the app's output in the message. Move work that needs the host's environment, such as database connections, into handlers.",
  },
  BUILD_FAILED: {
    area: "Deploy and CLI",
    summary: "Bundling the app for the host failed.",
    why: "Each host runs one JavaScript file, so the app and its imports must bundle without assets.",
    fix: "Fix the build errors in the message. Import data as JSON or TypeScript instead of other asset types, and keep the entry point outside `.discord0`.",
  },
  UNSUPPORTED_RUNTIME: {
    area: "Deploy and CLI",
    summary: "An adapter's handler ran outside the runtime it was built for.",
    why: "Each adapter wraps the app for one host's runtime and relies on its APIs, such as Lambda's response streaming.",
    fix: "Deploy the bundle with `discord0 deploy <adapter>` to the matching host, or import the adapter that matches where the code runs.",
  },
  ADAPTER_FAILED: {
    area: "Deploy and CLI",
    summary: "An adapter produced files discord0 refuses to write.",
    why: "Adapters may write only inside `.discord0/<adapter>`, so a buggy adapter can't overwrite the project.",
    fix: "This is a bug in the adapter. Report it with the path from the message.",
  },
  INIT_FAILED: {
    area: "Deploy and CLI",
    summary: "`discord0 init` can't create a project in the directory.",
    why: "`init` never overwrites files, so it needs a new or empty directory.",
    fix: "Pass a new directory, `discord0 init my-bot`, or empty the existing one.",
  },

  // Testing
  INVALID_TEST_INPUT: {
    area: "Testing",
    summary:
      "A `discord0/testing` helper got a command, option, or app the app doesn't define.",
    why: "The test client builds interactions from the app's own command definitions, the way Discord would, so it rejects names Discord would never send.",
    fix: 'Use the full path, such as `client.command("ticket open", { title: "Help" })`, and only option names the command defines.',
  },

  // Runtime logs
  HANDLER_FAILED: {
    area: "Runtime logs",
    summary: "An interaction, event, task, or webhook handler threw.",
    why: "discord0 catches the error so the request still gets an answer: users see the generic `messages.error` reply, webhooks get a 500, and events and tasks are logged.",
    fix: "Read the error and stack trace below the message. Report errors elsewhere with `app.onError()`.",
  },
  BACKGROUND_WORK_FAILED: {
    area: "Runtime logs",
    summary: "Work passed to `waitUntil` rejected after the response was sent.",
    why: "The response already went out, so the failure can only be logged.",
    fix: "Read the error below the message, and catch errors inside the background work if it needs its own handling.",
  },
  WEBHOOK_VERIFY_FAILED: {
    area: "Runtime logs",
    summary:
      "A webhook's `verify` function threw, so the request was rejected with 401.",
    why: "A verifier that throws can't vouch for the request, so discord0 treats it as unverified.",
    fix: "Return `false` (or a `Response`) for bad requests instead of throwing, and check the secret and header names.",
  },
  WEBHOOK_SECRET_UNSET: {
    area: "Runtime logs",
    summary: "`verifyHmac()` has no secret, so the webhook answered 503.",
    why: "Without the shared secret no request can be verified, so every request is refused until it's set.",
    fix: "Set the secret's environment variable on the host, then redeploy if the host needs it.",
  },
} as const satisfies Record<string, ErrorInfo>;

/**
 * Union of every stable discord0 error code in {@link errorCatalog}.
 *
 * @see [Error reference](https://discord0.babyak.dev/reference/errors/)
 */
export type ErrorCode = keyof typeof errorCatalog;

/** The docs anchor for `code`, as GitHub and Starlight slug its heading. */
export function errorDocsUrl(code: ErrorCode): string {
  return `${errorsDocsUrl}#${code.toLowerCase()}`;
}

/**
 * Optional overrides passed to `new Discord0Error(code, detail, options)`.
 *
 * @see [Error reference](https://discord0.babyak.dev/reference/errors/)
 */
export interface Discord0ErrorOptions {
  /** A fix specific to this occurrence, replacing the catalog's general one. */
  fix?: string;
  /** The underlying error, set as the standard `Error.cause`. */
  cause?: unknown;
}

/**
 * Error thrown by discord0. Match on `error.code`
 * rather than parsing the message string.
 *
 * @example
 * ```ts
 * import { Discord0Error } from "discord0";
 *
 * try {
 *   app.command("ping", "Duplicate", () => "Pong!");
 * } catch (error) {
 *   if (error instanceof Discord0Error && error.code === "DUPLICATE_COMMAND") {
 *     console.error(error.fix);
 *   }
 * }
 * ```
 *
 * @see [Error reference](https://discord0.babyak.dev/reference/errors/)
 */
export class Discord0Error extends Error {
  override name = "Discord0Error";
  /** A stable identifier, documented in `ERRORS.md`. */
  readonly code: ErrorCode;
  /** What went wrong, with the specifics: the first line of `message`. */
  detail: string;
  /** Why discord0 or Discord rejects it. */
  readonly why: string;
  /** What to change: the fix for this occurrence, or the catalog's general one. */
  readonly fix: string;
  /** The URL of the error's section in `ERRORS.md` on GitHub. */
  readonly docs: string;

  constructor(
    code: ErrorCode,
    detail: string,
    options: Discord0ErrorOptions = {},
  ) {
    super(
      "",
      options.cause === undefined ? undefined : { cause: options.cause },
    );
    const info: ErrorInfo = errorCatalog[code];
    this.code = code;
    this.detail = detail;
    this.why = info.why;
    this.fix = options.fix ?? info.fix;
    this.docs = errorDocsUrl(code);
    this.message = this.#format();
  }

  /** Prefixes the detail with where the error happened, such as `route("ticket")`. */
  addContext(context: string): void {
    if (this.detail.startsWith(context)) return;
    this.detail = `${context}: ${this.detail}`;
    this.message = this.#format();
  }

  /** A plain object for structured logs: `name`, `code`, `detail`, `why`, `fix`, and `docs`. */
  toJSON() {
    return {
      name: this.name,
      code: this.code,
      detail: this.detail,
      why: this.why,
      fix: this.fix,
      docs: this.docs,
    };
  }

  #format(): string {
    return formatDiagnostic(this.code, this.detail, this.fix);
  }
}

function formatDiagnostic(code: ErrorCode, detail: string, fix?: string) {
  const info: ErrorInfo = errorCatalog[code];
  return [
    `[${code}] ${detail}`,
    `  Why: ${info.why}`,
    `  Fix: ${fix ?? info.fix}`,
    `  Docs: ${errorDocsUrl(code)}`,
  ].join("\n");
}

/**
 * Logs a failure discord0 recovered from, such as a handler that threw, with
 * its code and fix, followed by the error itself.
 */
export function logError(code: ErrorCode, detail: string, error?: unknown) {
  const text = formatDiagnostic(code, detail);
  if (error === undefined) console.error(text);
  else console.error(`${text}\n  Error:`, error);
}

/**
 * A valid lowercase name close to `name`, for a fix line: `"Open Ticket"`
 * becomes `"open-ticket"`. Command names may keep letters from any script;
 * task names are ASCII only. Empty when nothing usable is left.
 */
export function suggestName(
  name: unknown,
  max: number,
  script: "ascii" | "unicode" = "ascii",
): string {
  if (typeof name !== "string") return "";
  const ascii = name.normalize("NFKD").replace(/\p{M}/gu, "");
  return (script === "ascii" ? ascii : name)
    .toLowerCase()
    .replace(
      script === "ascii"
        ? /[^a-z0-9_-]+/g
        : /[^-_ʼ\p{L}\p{N}\p{sc=Deva}\p{sc=Thai}]+/gu,
      "-",
    )
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, max);
}

/** The message of any thrown value. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Names an interaction for logs: `/ticket open`, `component "approve:42"`. */
export function describeInteraction(interaction: {
  type: number;
  data?: unknown;
}): string {
  const data = (interaction.data ?? {}) as {
    name?: string;
    custom_id?: string;
    options?: { name: string; type: number; options?: unknown[] }[];
  };
  if (interaction.type === 2 || interaction.type === 4) {
    const path = [data.name];
    let options = data.options;
    // Subcommand (1) and group (2) options name the rest of the path.
    while (options?.[0] && (options[0].type === 1 || options[0].type === 2)) {
      path.push(options[0].name);
      options = options[0].options as typeof options;
    }
    const command = `/${path.join(" ")}`;
    return interaction.type === 4 ? `autocomplete on ${command}` : command;
  }
  if (interaction.type === 3)
    return `component ${JSON.stringify(data.custom_id)}`;
  if (interaction.type === 5) return `modal ${JSON.stringify(data.custom_id)}`;
  return `interaction type ${interaction.type}`;
}
