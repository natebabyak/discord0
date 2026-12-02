import {
  type APIApplicationCommandInteraction,
  type APIChatInputApplicationCommandInteraction,
  type APIInteraction,
  type APIMessageApplicationCommandInteraction,
  type APIUserApplicationCommandInteraction,
  ApplicationCommandType,
  InteractionResponseType,
  InteractionType,
} from "discord-api-types/v10";

import {
  type Branch,
  checkChildren,
  checkDescription,
  checkName,
  checkSize,
  interactionPaths,
  type Leaf,
  limits,
  type Menu,
  type Node,
  toCommandData,
  type TopLevel,
} from "./commands/command-tree";
import type { InferOptions } from "./commands/infer-options";
import { parseOptions } from "./commands/parse-options";
import type {
  CommandConfig,
  CommandData,
  CommandOption,
  ContextMenuConfig,
  RouteConfig,
} from "./commands/types";
import {
  CustomId,
  type CustomIdParams,
  type InferCustomIdParams,
} from "./components/custom-id";
import {
  describeInteraction,
  Discord0Error,
  logError,
  suggestName,
} from "./errors";
import { EventContext } from "./events/context";
import { handleEventRequest } from "./events/handle-event";
import { type EventPayload, parseEvent } from "./events/parse-event";
import type {
  DiscordEvent,
  EventHandler,
  EventsData,
  EventType,
} from "./events/types";
import { handleInteraction } from "./http/handle-interaction";
import type { HostDefaults } from "./http/host-defaults";
import { isAbsolutePath } from "./http/path";
import type { AppExecutionContext } from "./http/types";
import { createSignatureVerifier } from "./http/verify-signature";
import { AutocompleteContext } from "./interactions/contexts/autocomplete";
import { CommandContext } from "./interactions/contexts/command";
import { ComponentContext } from "./interactions/contexts/component";
import { ModalContext } from "./interactions/contexts/modal";
import { CustomIdRouter } from "./interactions/custom-id-router";
import { handleAutocomplete } from "./interactions/handle-autocomplete";
import { handleMessage } from "./interactions/handle-message";
import {
  type InteractionMessages,
  resolveMessages,
} from "./interactions/messages";
import type {
  InteractionDispatch,
  InteractionHandlingOptions,
} from "./interactions/router-types";
import type {
  AutocompleteChoices,
  InteractionResponse,
  MessageData,
  Respond,
} from "./interactions/types";
import { createREST } from "./rest/create-rest";
import {
  type InternalDiscordOptions,
  restKey,
  testingKey,
  type TestingOverrides,
} from "./rest/internal";
import type { RateLimitStore } from "./rest/rate-limits/store";
import type { DiscordREST } from "./rest/types";
import { TaskContext } from "./tasks/context";
import { checkTimezone, parseCron } from "./tasks/cron";
import type {
  RunTaskOptions,
  TaskConfig,
  TaskData,
  TaskHandler,
} from "./tasks/types";
import {
  handleWebhook,
  type WebhookEntry,
  webhookEntry,
} from "./webhooks/handle-webhook";
import type {
  WebhookConfig,
  WebhookData,
  WebhookHandler,
  WebhookOptions,
} from "./webhooks/types";

type Awaitable<T> = T | Promise<T>;

/**
 * Handler for a slash command, context menu, component, or modal interaction.
 * Return a string or {@link MessageData} to reply, or call methods on `c`
 * (such as `c.reply()`, `c.defer()`, or `c.showModal()`). After a deferral, a
 * returned message edits the deferred reply. If the handler returns without
 * responding, the user sees the `noResponse` fallback message.
 *
 * @example
 * ```ts
 * import type { CommandContext, Handler } from "discord0";
 *
 * const ping: Handler<CommandContext> = () => "Pong!";
 * ```
 *
 * @see [Quick start](https://discord0.babyak.dev/start/quick-start/)
 */
export type Handler<Context> = (
  c: Context,
) => Awaitable<string | MessageData | void>;

/**
 * Handler for an autocomplete interaction registered with `app.autocomplete()`.
 * Return up to 25 `{ name, value }` choices, or send them with `c.choices()`.
 * If the handler throws, or hasn't answered after `autoDeferAfterMs`, discord0
 * sends an empty list.
 *
 * @example
 * ```ts
 * import type { AutocompleteHandler } from "discord0";
 *
 * const search: AutocompleteHandler = (c) => [
 *   { name: "Getting started", value: "quick-start" },
 * ];
 * ```
 *
 * @see [Autocomplete in Discord's documentation](https://discord.com/developers/docs/interactions/application-commands#autocomplete)
 */
export type AutocompleteHandler = (
  c: AutocompleteContext,
) => Awaitable<AutocompleteChoices | void>;

/**
 * Callback passed to `app.onError()`. It runs when handling an interaction
 * fails, such as when a handler throws or the received options don't match
 * the command's definition. It receives the error, the raw interaction, and
 * the milliseconds since the interaction arrived. Async work is tracked
 * through completion. Errors are ignored.
 *
 * @example
 * ```ts
 * app.onError((error, interaction, durationMs) => {
 *   console.error(interaction.id, durationMs, error);
 * });
 * ```
 *
 * @see [Fallback messages and lifecycle hooks](https://discord0.babyak.dev/guides/deferred-work/#fallback-messages-and-lifecycle-hooks)
 */
export type ErrorHandler = (
  error: unknown,
  interaction: APIInteraction,
  durationMs: number,
) => unknown;

/**
 * Callback passed to `app.beforeHandle()` that runs before each verified
 * interaction is routed. Async work runs alongside routing and is tracked
 * through completion. Errors are ignored.
 *
 * @example
 * ```ts
 * app.beforeHandle((interaction) => {
 *   console.log("Incoming interaction", interaction.id);
 * });
 * ```
 *
 * @see [Fallback messages and lifecycle hooks](https://discord0.babyak.dev/guides/deferred-work/#fallback-messages-and-lifecycle-hooks)
 */
export type BeforeHandleHandler = (interaction: APIInteraction) => unknown;

/**
 * Callback passed to `app.afterHandle()`. It runs once the interaction's
 * handling finishes, including deferred work and failed runs, and receives the
 * interaction and the milliseconds since it arrived. Errors it throws are
 * ignored. Async work is tracked through completion.
 *
 * @example
 * ```ts
 * app.afterHandle((interaction, durationMs) => {
 *   console.log(interaction.id, `${durationMs}ms`);
 * });
 * ```
 *
 * @see [Fallback messages and lifecycle hooks](https://discord0.babyak.dev/guides/deferred-work/#fallback-messages-and-lifecycle-hooks)
 */
export type AfterHandleHandler = (
  interaction: APIInteraction,
  durationMs: number,
) => unknown;

/**
 * Configuration options passed to `new Discord(options)`.
 *
 * @example
 * ```ts
 * import { Discord, type DiscordOptions } from "discord0";
 *
 * const options: DiscordOptions = {
 *   autoDeferAfterMs: 1500,
 *   messages: { error: "Something went wrong." },
 * };
 * const app = new Discord(options);
 * ```
 *
 * @see [Configuration](https://discord0.babyak.dev/guides/configuration/)
 * @see [Deferred work](https://discord0.babyak.dev/guides/deferred-work/)
 */
export interface DiscordOptions {
  /** Bot token (default: the `DISCORD_BOT_TOKEN` environment variable, then `BOT_TOKEN`). */
  token?: string;
  /**
   * Application public key in hex (default: the `DISCORD_PUBLIC_KEY`
   * environment variable, then `PUBLIC_KEY`). `app.fetch` throws
   * `MISSING_PUBLIC_KEY` when neither is set.
   */
  publicKey?: string;
  /** Interactions endpoint path (default: `/interactions`). */
  path?: string;
  /**
   * Webhook Events URL path, served once `app.event()` is used (default:
   * `/events`). It must start with `/` and differ from `path`.
   */
  eventsPath?: string;
  /**
   * Request body limit in bytes for interactions, webhook events, and webhook
   * routes (default: 1,048,576). Larger requests answer `413`.
   */
  maxBodyBytes?: number;
  /**
   * How far, in seconds, the signature timestamp of an interaction or webhook
   * event may be from now (default: 300). Requests outside it answer `401`.
   */
  maxTimestampAge?: number;
  /**
   * Milliseconds after which discord0 defers a handler that hasn't responded,
   * from 0 to below 3000 (default: 2000, or the adapter's default). Other
   * values throw `INVALID_APP_OPTION`.
   */
  autoDeferAfterMs?: number;
  /** Whether automatic deferrals are ephemeral (default: `true`). */
  autoDeferEphemeral?: boolean;
  /** Replacements for the built-in fallback replies. */
  messages?: InteractionMessages;
  /**
   * Rate-limit state for the app's REST client (default: an in-memory store
   * private to this app). Pass a shared store when many concurrent isolates
   * use one bot token.
   */
  rateLimitStore?: RateLimitStore;
}

type SlashHandler = Handler<CommandContext<Record<string, unknown>>>;
type MenuHandler = Handler<
  CommandContext<Record<never, never>, APIApplicationCommandInteraction>
>;
type CommandRun = SlashHandler | MenuHandler;
type ComponentHandler = Handler<ComponentContext<CustomIdParams>>;
type ModalHandler = Handler<ModalContext<CustomIdParams>>;
type CustomIdEntry<H> = { customId: string | CustomId; handler: H };

function env(...names: string[]): string | undefined {
  for (const name of names) {
    const value = globalThis.process?.env[name];
    if (value) return value;
  }
  return undefined;
}

/** `"approve:{id}"` becomes a template; IDs without `{param}` stay exact. */
function customIdPattern(customId: string | CustomId): string | CustomId {
  return typeof customId === "string" && /\{[^}]*\}/.test(customId)
    ? new CustomId(customId)
    : customId;
}

const commandKinds: Record<string, string> = {
  [ApplicationCommandType.ChatInput]: "slash",
  [ApplicationCommandType.User]: "user",
  [ApplicationCommandType.Message]: "message",
};

const commandKey = (type: number, path: string) => `${type}:${path}`;

/** Task names become file and function names on some hosts. */
const taskName = /^[a-z0-9][a-z0-9_-]{0,63}$/;
type TaskEntry = TaskData & { handler: TaskHandler };
type SignatureVerifier = ReturnType<typeof createSignatureVerifier>;
type TestRequest = {
  overrides: TestingOverrides;
  verifier: () => SignatureVerifier;
};

/** Every handled command under `node`, keyed by type and full path. */
function* leaves(
  node: TopLevel<CommandRun>,
  prefix = "",
): Generator<[string, Leaf<CommandRun> | Menu<CommandRun>]> {
  const path = prefix ? `${prefix} ${node.data.name}` : node.data.name;
  if (node.kind === "branch")
    for (const child of node.children) yield* leaves(child, path);
  else
    yield [
      commandKey(node.data.type ?? ApplicationCommandType.ChatInput, path),
      node,
    ];
}

/**
 * A Discord HTTP interactions router. Register slash commands, components,
 * modals, autocomplete, context menus, scheduled tasks, webhooks, and Discord
 * webhook events, then default-export the app for any deployment adapter.
 *
 * @example
 * ```ts
 * import { Discord } from "discord0";
 *
 * const app = new Discord();
 * app.command("ping", "Replies with Pong!", () => "Pong!");
 * app.component("approve:{id}", (c) => c.update(`Approved ${c.params.id}`));
 *
 * export default app;
 * ```
 *
 * @see [Quick start](https://discord0.babyak.dev/start/quick-start/)
 * @see [Organizing features with sub-apps](https://discord0.babyak.dev/guides/features/)
 */
export class Discord {
  readonly #options: DiscordOptions & InternalDiscordOptions;
  #delay: number;
  /** True when the constructor set `autoDeferAfterMs`, so adapters leave it alone. */
  readonly #autoDeferFromUser: boolean;
  readonly #messages: Required<InteractionMessages>;
  readonly #maxBodyBytes: number;
  readonly #maxTimestampAge: number;
  /** Top-level commands in registration order, keyed by type and name. */
  readonly #top = new Map<string, TopLevel<CommandRun>>();
  /** Handled commands keyed by type and full path, such as `1:ticket open`. */
  readonly #index = new Map<string, Leaf<CommandRun> | Menu<CommandRun>>();
  /** Autocomplete handlers keyed by full command path. */
  readonly #autocomplete = new Map<string, AutocompleteHandler>();
  #components = new CustomIdRouter<ComponentHandler>("component");
  #modals = new CustomIdRouter<ModalHandler>("modal");
  /** Component and modal registrations in order, copied by `route()`. */
  readonly #componentList: CustomIdEntry<ComponentHandler>[] = [];
  readonly #modalList: CustomIdEntry<ModalHandler>[] = [];
  /** Scheduled tasks keyed by name, in registration order. */
  readonly #tasks = new Map<string, TaskEntry>();
  /** Outside-API webhook routes keyed by path, in registration order. */
  readonly #webhooks = new Map<string, WebhookEntry>();
  /** Webhook event handlers keyed by event type, in registration order. */
  readonly #events = new Map<string, EventHandler[]>();
  /** Set once another app mounts this one; names that mount. */
  #sealedBy: string | undefined;
  #hasLifecycleHook = false;
  #rest: DiscordREST | undefined;
  #signatureVerifier: SignatureVerifier | undefined;
  #testRequests: WeakMap<Request, TestRequest> | undefined;
  readonly #getRest = () => this.rest;
  #beforeHandle: BeforeHandleHandler | undefined;
  #afterHandle: AfterHandleHandler | undefined;
  #onError: ErrorHandler = (error, interaction) => {
    logError(
      "HANDLER_FAILED",
      `The handler for ${describeInteraction(interaction)} threw`,
      error,
    );
  };

  constructor(options: DiscordOptions & InternalDiscordOptions = {}) {
    this.#options = options;
    this.#autoDeferFromUser = options.autoDeferAfterMs !== undefined;
    this.#delay = options.autoDeferAfterMs ?? 2000;
    this.#messages = resolveMessages(options.messages);
    this.#maxBodyBytes = options.maxBodyBytes ?? 1_048_576;
    this.#maxTimestampAge = options.maxTimestampAge ?? 300;
    if (
      !Number.isFinite(this.#maxBodyBytes) ||
      this.#maxBodyBytes < 1 ||
      !Number.isFinite(this.#maxTimestampAge) ||
      this.#maxTimestampAge <= 0
    )
      throw new Discord0Error(
        "INVALID_APP_OPTION",
        "maxBodyBytes and maxTimestampAge must be positive finite numbers",
      );
    if (!isAbsolutePath(this.interactionsPath))
      throw new Discord0Error(
        "INVALID_APP_OPTION",
        `path must be an absolute URL path, such as "/interactions", but got ${JSON.stringify(options.path)}`,
      );
    if (!Number.isFinite(this.#delay) || this.#delay < 0 || this.#delay >= 3000)
      throw new Discord0Error(
        "INVALID_APP_OPTION",
        `autoDeferAfterMs must be from 0 to below 3000, but got ${this.#delay}`,
      );
    if (
      options.eventsPath !== undefined &&
      (typeof options.eventsPath !== "string" ||
        !isAbsolutePath(options.eventsPath))
    )
      throw new Discord0Error(
        "INVALID_APP_OPTION",
        `eventsPath must be an absolute path, such as "/events", but got ${JSON.stringify(options.eventsPath)}`,
      );
    if (this.#eventsPath === this.interactionsPath)
      throw new Discord0Error(
        "PATH_CONFLICT",
        `eventsPath must differ from the interactions path, but both are ${this.#eventsPath}`,
        {
          fix: 'Discord sends webhook events and interactions to separate URLs, so give them different paths, such as eventsPath: "/events".',
        },
      );
  }

  get #eventsPath(): string {
    return this.#options.eventsPath ?? "/events";
  }

  /** Path this app serves for signed Discord interactions. */
  get interactionsPath(): string {
    return this.#options.path ?? "/interactions";
  }

  /** The app's typed, rate-limited Discord REST client, created on first use. */
  get rest(): DiscordREST {
    this.#rest ??=
      this.#options[restKey] ??
      createREST({
        token: this.#options.token ?? env("DISCORD_BOT_TOKEN", "BOT_TOKEN"),
        store: this.#options.rateLimitStore,
      });
    return this.#rest;
  }

  [testingKey]() {
    let verifier: SignatureVerifier | undefined;
    return {
      dispatch: (interaction: APIInteraction, overrides: TestingOverrides) =>
        this.#dispatch(interaction, overrides),
      runTask: (
        name: string,
        options: RunTaskOptions,
        overrides: TestingOverrides,
      ) => this.#runTask(name, options, overrides.rest),
      bindRequest: (
        request: Request,
        publicKey: string,
        overrides: TestingOverrides,
      ) => {
        this.#testRequests ??= new WeakMap();
        this.#testRequests.set(request, {
          overrides,
          verifier: () =>
            (verifier ??= createSignatureVerifier(
              publicKey,
              this.#maxTimestampAge,
            )),
        });
      },
    };
  }

  /**
   * Command definitions in registration order, as sent when syncing. Mounted
   * sub-apps appear as subcommands and subcommand groups.
   */
  get commands(): CommandData[] {
    return [...this.#top.values()].map(toCommandData);
  }

  /**
   * Scheduled tasks in registration order, including mounted sub-apps' tasks.
   * `discord0 deploy` reads them to write the host's schedule.
   */
  get tasks(): TaskData[] {
    return [...this.#tasks.values()].map(({ name, expression, timezone }) => ({
      name,
      expression,
      timezone,
    }));
  }

  /**
   * Webhook routes in registration order, including mounted sub-apps' routes.
   * `discord0 deploy` reads them to route each path to the app.
   */
  get webhooks(): WebhookData[] {
    return [...this.#webhooks.values()].map(({ path, methods }) => ({
      path,
      methods: [...methods],
    }));
  }

  /**
   * The Webhook Events URL path and the event types with handlers, or
   * `undefined` when no `app.event()` handler is registered. `discord0 deploy`
   * reads it to route the path and print the URL.
   */
  get events(): EventsData | undefined {
    if (!this.#events.size) return undefined;
    return { path: this.#eventsPath, types: [...this.#events.keys()] };
  }

  /**
   * Handles a webhook event that Discord sends over HTTP, such as
   * `APPLICATION_AUTHORIZED` or `ENTITLEMENT_CREATE`, with no Gateway:
   *
   * ```ts
   * app.event("APPLICATION_AUTHORIZED", (c) => {
   *   console.log(`${c.data.user.username} installed the app`);
   * });
   * ```
   *
   * Discord sends events to `eventsPath` (default: `/events`), the Webhook
   * Events URL you set in the Developer Portal. discord0 verifies each request
   * with the app's public key, as it does interactions, and answers `204` at
   * once. The handlers then run through the host's `waitUntil`. An event type
   * may have several handlers, such as one per sub-app, and they run
   * together. discord0 logs handler errors with the code `HANDLER_FAILED`.
   *
   * Throws `INVALID_EVENT_TYPE` unless `type` is uppercase letters, digits,
   * and underscores, and `MISSING_HANDLER` without a handler.
   */
  event<const Type extends EventType>(
    type: Type,
    handler: EventHandler<Type>,
  ): this {
    this.#assertOpen();
    if (typeof type !== "string" || !/^[A-Z][A-Z0-9_]*$/.test(type))
      throw new Discord0Error(
        "INVALID_EVENT_TYPE",
        `Invalid event type ${JSON.stringify(type)}`,
      );
    if (typeof handler !== "function")
      throw new Discord0Error(
        "MISSING_HANDLER",
        `Event ${type} needs a handler`,
      );
    const handlers = this.#events.get(type) ?? [];
    handlers.push(handler as EventHandler);
    this.#events.set(type, handlers);
    return this;
  }

  /**
   * Runs the handlers for an already verified webhook event body, for tests
   * and custom transports, and resolves when they finish. A PING or an event
   * type with no handler does nothing. If one handler fails, the promise
   * rejects with its error. If several fail, it rejects with an
   * `AggregateError`. An invalid body throws `INVALID_EVENT_BODY`.
   */
  async dispatchEvent(body: DiscordEvent): Promise<void> {
    const payload = parseEvent(body);
    if (!payload)
      throw new Discord0Error(
        "INVALID_EVENT_BODY",
        "Invalid webhook event body passed to dispatchEvent()",
      );
    if (payload.type === 1) await this.#runEvent(payload, this.#getRest);
  }

  /**
   * Accepts HTTP requests from an outside API, such as GitHub or Stripe, at an
   * exact path. `verify` checks each request first. It's required, so pass
   * `false` only on purpose. The handler returns a `Response`, and can post to
   * Discord after it with `c.waitUntil`:
   *
   * ```ts
   * const verify = verifyHmac({
   *   secret: () => process.env.GITHUB_WEBHOOK_SECRET,
   *   header: "x-hub-signature-256",
   *   prefix: "sha256=",
   * });
   *
   * app.webhook("/webhooks/github", { verify }, (c) => {
   *   const push = c.json<{ ref: string }>();
   *   c.waitUntil(c.send(channelId, `Pushed to ${push.ref}`));
   *   return new Response(null, { status: 202 });
   * });
   * ```
   *
   * `discord0 deploy` routes the path to the app on every host. Requests to it
   * never reach the interactions endpoint or its Ed25519 check.
   *
   * Throws `INVALID_WEBHOOK` for a path that isn't static and absolute,
   * `WEBHOOK_NEEDS_VERIFY` without `verify`, and `PATH_CONFLICT` for a path
   * that another webhook, the interactions endpoint, or the events endpoint
   * already uses.
   */
  webhook(path: string, options: WebhookOptions, handler: WebhookHandler): this;
  webhook(config: WebhookConfig, handler: WebhookHandler): this;
  webhook(
    config: string | WebhookConfig,
    options: WebhookOptions | WebhookHandler,
    handler?: WebhookHandler,
  ): this {
    this.#assertOpen();
    const input: WebhookConfig =
      typeof config === "string"
        ? { ...(options as WebhookOptions), path: config }
        : config;
    const entry = webhookEntry(input, (handler ?? options) as WebhookHandler);
    this.#checkWebhookPath(entry.path);
    this.#webhooks.set(entry.path, entry);
    return this;
  }

  /**
   * Registers a scheduled task. `discord0 deploy` adds its schedule to the
   * host, which then calls the handler. The app itself starts no timers.
   *
   * ```ts
   * app.task("standup", "0 13 * * 1-5", (c) => c.send(channelId, "Standup!"));
   * ```
   *
   * Throws `INVALID_TASK` for a bad name or a missing handler, `INVALID_CRON`
   * for an unsupported expression, `INVALID_TIMEZONE` for an unknown time
   * zone, and `DUPLICATE_TASK` when the name is taken.
   */
  task(name: string, expression: string, handler: TaskHandler): this;
  task(config: TaskConfig, handler: TaskHandler): this;
  task(
    config: string | TaskConfig,
    expression: string | TaskHandler,
    handler?: TaskHandler,
  ): this {
    this.#assertOpen();
    const input: TaskConfig =
      typeof config === "string"
        ? { name: config, expression: expression as string }
        : config;
    const run = (handler ?? expression) as TaskHandler;
    if (typeof input.name !== "string" || !taskName.test(input.name))
      throw new Discord0Error(
        "INVALID_TASK",
        `Invalid task name ${JSON.stringify(input.name)}: use 1-64 lowercase letters, digits, hyphens, and underscores`,
        typeof input.name === "string" && suggestName(input.name, 64)
          ? {
              fix: `Rename it, for example to "${suggestName(input.name, 64)}".`,
            }
          : {},
      );
    if (typeof run !== "function")
      throw new Discord0Error(
        "INVALID_TASK",
        `Task ${input.name} needs a handler`,
      );
    const timezone = input.timezone ?? "UTC";
    checkTimezone(timezone);
    const entry: TaskEntry = {
      name: input.name,
      expression: parseCron(input.expression),
      timezone,
      handler: run,
    };
    if (this.#tasks.has(entry.name))
      throw new Discord0Error(
        "DUPLICATE_TASK",
        `Duplicate task: ${entry.name}`,
      );
    this.#tasks.set(entry.name, entry);
    return this;
  }

  /**
   * Runs a task now and resolves when its handler finishes. Handler errors
   * reject, and an unknown name rejects with `UNKNOWN_TASK`. Adapters call it
   * when the host's schedule fires, and it works from tests, scripts, and
   * schedulers of your own.
   */
  runTask(name: string, options: RunTaskOptions = {}): Promise<void> {
    return this.#runTask(name, options, this.#getRest);
  }

  async #runTask(
    name: string,
    options: RunTaskOptions,
    rest: () => DiscordREST,
  ): Promise<void> {
    const entry = this.#tasks.get(name);
    if (!entry)
      throw new Discord0Error("UNKNOWN_TASK", `Unknown task: ${name}`, {
        fix: `Use one of the app's tasks: ${[...this.#tasks.keys()].join(", ") || "none yet; register one with app.task()"}.`,
      });
    const { handler, ...task } = entry;
    await handler(
      new TaskContext(task, options.scheduledTime ?? new Date(), rest),
    );
  }

  /**
   * Registers a slash command. Pass a config with `options` to receive typed
   * values in `c.options`. Return a message from the handler to reply.
   *
   * Throws `INVALID_COMMAND_NAME` unless the name is 1 to 32 lowercase
   * letters, numbers, `-`, or `_`, `INVALID_DESCRIPTION` unless the
   * description has 1 to 100 characters, `DUPLICATE_COMMAND` when the name is
   * taken, and `COMMAND_TOO_LARGE` or `TOO_MANY_COMMANDS` past Discord's limits.
   */
  command(
    name: string,
    description: string,
    handler: Handler<CommandContext<Record<never, never>>>,
  ): this;
  command<const Options extends readonly CommandOption[] = []>(
    config: CommandConfig<Options>,
    handler: Handler<CommandContext<InferOptions<Options>>>,
  ): this;
  command(
    config: string | CommandConfig,
    description: string | Handler<CommandContext<never>>,
    handler?: Handler<CommandContext<never>>,
  ): this {
    this.#assertOpen();
    const input: CommandConfig =
      typeof config === "string"
        ? { name: config, description: description as string }
        : config;
    const run = (handler ?? description) as SlashHandler;
    if (typeof input.description !== "string")
      throw new Discord0Error(
        "INVALID_DESCRIPTION",
        `Slash commands require a description, and /${input.name} has none`,
      );
    // Check now, so a bad name fails here rather than at command sync.
    checkName(input.name, "command");
    checkDescription(input.description, `/${input.name}`);
    const data = structuredClone({
      ...input,
      type: ApplicationCommandType.ChatInput,
      options: [...(input.options ?? [])],
    });
    checkSize(data);
    this.#addTop([{ kind: "leaf", data, run }]);
    return this;
  }

  /**
   * Registers a user context menu command. `c.interaction.data.target_id` is
   * the user it was used on. Throws `DUPLICATE_COMMAND` when the name is
   * taken, and `TOO_MANY_COMMANDS` past Discord's 15 user commands.
   */
  user(
    config: string | ContextMenuConfig,
    handler: Handler<
      CommandContext<Record<never, never>, APIUserApplicationCommandInteraction>
    >,
  ): this {
    this.#menu(ApplicationCommandType.User, config, handler as MenuHandler);
    return this;
  }

  /**
   * Registers a message context menu command. `c.interaction.data.target_id`
   * is the message it was used on. Throws `DUPLICATE_COMMAND` when the name is
   * taken, and `TOO_MANY_COMMANDS` past Discord's 15 message commands.
   */
  message(
    config: string | ContextMenuConfig,
    handler: Handler<
      CommandContext<
        Record<never, never>,
        APIMessageApplicationCommandInteraction
      >
    >,
  ): this {
    this.#menu(ApplicationCommandType.Message, config, handler as MenuHandler);
    return this;
  }

  /**
   * Answers autocomplete for a slash command. Return choices to send them.
   * Name a subcommand by its path, such as `"ticket open"`. On a sub-app, use
   * the name relative to the sub-app, as for its commands. Throws
   * `DUPLICATE_AUTOCOMPLETE` when the command already has a handler.
   */
  autocomplete(command: string, handler: AutocompleteHandler): this {
    this.#assertOpen();
    if (this.#autocomplete.has(command))
      throw new Discord0Error(
        "DUPLICATE_AUTOCOMPLETE",
        `Duplicate autocomplete: ${command}`,
      );
    this.#autocomplete.set(command, handler);
    return this;
  }

  /**
   * Handles a component custom ID. `{name}` segments, as in `"approve:{id}"`,
   * match any value and arrive typed in `c.params`. Exact IDs win over
   * templates. Throws `DUPLICATE_HANDLER` for an ID that is already registered
   * or a template that can match the same IDs as another.
   */
  component<const Id extends string>(
    customId: Id,
    handler: Handler<ComponentContext<InferCustomIdParams<Id>>>,
  ): this;
  component<Params extends CustomIdParams>(
    customId: CustomId<Params>,
    handler: Handler<ComponentContext<Params>>,
  ): this;
  component(
    customId: string | CustomId,
    handler: Handler<ComponentContext<never>>,
  ): this {
    this.#assertOpen();
    const entry = { customId, handler: handler as ComponentHandler };
    this.#components.add(customIdPattern(customId), entry.handler);
    this.#componentList.push(entry);
    return this;
  }

  /**
   * Handles a modal submission custom ID. Templates and errors work as in
   * `component`.
   */
  modal<const Id extends string>(
    customId: Id,
    handler: Handler<ModalContext<InferCustomIdParams<Id>>>,
  ): this;
  modal<Params extends CustomIdParams>(
    customId: CustomId<Params>,
    handler: Handler<ModalContext<Params>>,
  ): this;
  modal(
    customId: string | CustomId,
    handler: Handler<ModalContext<never>>,
  ): this {
    this.#assertOpen();
    const entry = { customId, handler: handler as ModalHandler };
    this.#modals.add(customIdPattern(customId), entry.handler);
    this.#modalList.push(entry);
    return this;
  }

  /**
   * Mounts a sub-app, so a feature can live in its own file.
   *
   * With a name, the sub-app's slash commands become subcommands of that
   * command (`/ticket open`), and its own mounts become subcommand groups.
   * Without one, its commands join this app at the top level. Components,
   * modals, tasks, webhook routes, and event handlers keep their custom IDs,
   * names, paths, and event types either way.
   *
   * Mounting seals the sub-app, and later registrations on it throw
   * `APP_SEALED`. Register everything on it first, and mount inner sub-apps
   * before outer ones. The sub-app must not set constructor options or
   * lifecycle hooks (`SUB_APP_CONFIGURED`), since this app's settings apply to
   * its handlers. A named mount can't hold context menu commands
   * (`MOUNT_CONTEXT_MENU`).
   */
  route(app: Discord): this;
  route(name: string, description: string, app: Discord): this;
  route(config: RouteConfig, app: Discord): this;
  route(
    first: Discord | string | RouteConfig,
    second?: string | Discord,
    third?: Discord,
  ): this {
    const config: RouteConfig | undefined =
      first instanceof Discord
        ? undefined
        : typeof first === "string"
          ? { name: first, description: second as string }
          : first;
    const sub = (
      first instanceof Discord ? first : (third ?? second)
    ) as Discord;
    const label = config ? `route("${config.name}")` : "route()";
    if (!(sub instanceof Discord))
      throw new Discord0Error(
        "INVALID_MOUNT",
        `${label}: pass the sub-app to mount`,
      );
    try {
      this.#assertOpen();
      this.#mount(config, sub);
    } catch (error) {
      if (error instanceof Discord0Error) error.addContext(label);
      throw error;
    }
    sub.#sealedBy = label;
    return this;
  }

  /**
   * Runs `handler` before each verified interaction is routed. A later call
   * replaces the earlier handler.
   */
  beforeHandle(handler: BeforeHandleHandler): this {
    this.#assertOpen();
    this.#beforeHandle = handler;
    this.#hasLifecycleHook = true;
    return this;
  }

  /**
   * Runs `handler` after each interaction's handling finishes, with the
   * duration in milliseconds. A later call replaces the earlier handler.
   */
  afterHandle(handler: AfterHandleHandler): this {
    this.#assertOpen();
    this.#afterHandle = handler;
    this.#hasLifecycleHook = true;
    return this;
  }

  /**
   * Reports handler errors with how long handling took, in place of the
   * default handler, which logs them with the code `HANDLER_FAILED`. The user
   * still sees the `messages.error` reply. A later call replaces the earlier
   * handler.
   */
  onError(handler: ErrorHandler): this {
    this.#assertOpen();
    this.#onError = handler;
    this.#hasLifecycleHook = true;
    return this;
  }

  /**
   * Applies adapter defaults for options the app left unset. User constructor
   * values always win. Adapters call this when wrapping the app. Throws
   * `INVALID_APP_OPTION` when `autoDeferAfterMs` isn't from 0 to below 3000.
   */
  applyHostDefaults(defaults: HostDefaults): this {
    if (this.#autoDeferFromUser || defaults.autoDeferAfterMs === undefined)
      return this;
    const delay = defaults.autoDeferAfterMs;
    if (!Number.isFinite(delay) || delay < 0 || delay >= 3000)
      throw new Discord0Error(
        "INVALID_APP_OPTION",
        `autoDeferAfterMs from the adapter must be from 0 to below 3000, but got ${delay}`,
      );
    this.#delay = delay;
    return this;
  }

  /**
   * Routes an interaction without checking its signature, for tests and
   * custom transports. Send `response` as the HTTP reply, and pass
   * `completion` to the host's `waitUntil` so deferred work finishes.
   */
  dispatch(interaction: APIInteraction): InteractionDispatch {
    return this.#dispatch(interaction);
  }

  #dispatch(
    interaction: APIInteraction,
    testing?: TestingOverrides,
  ): InteractionDispatch {
    const started = Date.now();
    let hookWork: Promise<void>[] | undefined;
    const track = (run: () => unknown) => {
      const pending = this.#invokeHook(run);
      if (pending) (hookWork ??= []).push(pending);
    };
    const reportError = (error: unknown) => {
      testing?.report(error, interaction);
      track(() => this.#onError(error, interaction, Date.now() - started));
    };
    if (this.#beforeHandle) track(() => this.#beforeHandle?.(interaction));
    const {
      promise: response,
      resolve,
      reject,
    } = Promise.withResolvers<InteractionResponse>();
    const completion = this.#route(
      interaction,
      async (body) => {
        resolve(body);
      },
      {
        delay: this.#delay,
        ephemeral: this.#options.autoDeferEphemeral ?? true,
        messages: this.#messages,
        reportError,
      },
      testing?.rest ?? this.#getRest,
    )
      .catch((error: unknown) => {
        reportError(error);
        reject(error);
      })
      .finally(() => {
        if (this.#afterHandle)
          track(() => this.#afterHandle?.(interaction, Date.now() - started));
        if (hookWork) return Promise.all(hookWork).then(() => {});
      });
    return { response, completion };
  }

  /**
   * Serves the signed interactions endpoint, the events endpoint once
   * `app.event()` is used, and any webhook routes. Other paths answer `404`.
   * Pass the host's execution context so deferred work runs to completion.
   * The method is bound, so `{ fetch: app.fetch }` works.
   */
  fetch = (
    request: Request,
    execution?: AppExecutionContext,
  ): Promise<Response> => {
    const path = new URL(request.url).pathname;
    const webhook = this.#webhooks.get(path);
    const test = this.#testRequests?.get(request);
    const rest = test?.overrides.rest ?? this.#getRest;
    if (webhook)
      return handleWebhook(webhook, request, {
        execution,
        maxBodyBytes: this.#maxBodyBytes,
        rest,
      });
    const isEvent = path === this.#eventsPath && this.#events.size > 0;
    if (path !== this.interactionsPath && !isEvent)
      return Promise.resolve(new Response("Not Found", { status: 404 }));
    const options = {
      verifier: test?.verifier ?? this.#getVerifier,
      maxBodyBytes: this.#maxBodyBytes,
      execution,
    };
    if (isEvent)
      return handleEventRequest(request, {
        ...options,
        run: (payload) =>
          this.#runEvent(payload, rest).catch((error: unknown) => {
            logError(
              "HANDLER_FAILED",
              `A handler for the ${payload.event.type} event threw`,
              error,
            );
          }),
      });
    return handleInteraction(request, {
      ...options,
      dispatch: (interaction) => this.#dispatch(interaction, test?.overrides),
    });
  };

  readonly #getVerifier = () =>
    (this.#signatureVerifier ??= createSignatureVerifier(
      this.#publicKey(),
      this.#maxTimestampAge,
    ));

  #publicKey(): string {
    const publicKey =
      this.#options.publicKey ?? env("DISCORD_PUBLIC_KEY", "PUBLIC_KEY");
    if (!publicKey)
      throw new Discord0Error(
        "MISSING_PUBLIC_KEY",
        "DISCORD_PUBLIC_KEY is unset, so the app can't verify that requests come from Discord",
      );
    return publicKey;
  }

  /** Runs every handler for the event together; rejects if any fails. */
  async #runEvent(
    payload: Extract<EventPayload, { type: 1 }>,
    rest: () => DiscordREST,
  ): Promise<void> {
    const handlers = this.#events.get(payload.event.type) ?? [];
    const results = await Promise.allSettled(
      handlers.map(async (handler) =>
        handler(new EventContext(payload.event, payload.applicationId, rest)),
      ),
    );
    const errors = results.flatMap((result) =>
      result.status === "rejected" ? [result.reason as unknown] : [],
    );
    if (errors.length === 1) throw errors[0];
    if (errors.length)
      throw new AggregateError(
        errors,
        `${errors.length} ${payload.event.type} handlers failed`,
      );
  }

  #assertOpen(): void {
    if (this.#sealedBy)
      throw new Discord0Error(
        "APP_SEALED",
        `This app is sealed because it was mounted with ${this.#sealedBy}`,
      );
  }

  /** Throws when `path` is taken by another webhook or the interactions endpoint. */
  #checkWebhookPath(path: string): void {
    if (path === this.interactionsPath)
      throw new Discord0Error(
        "PATH_CONFLICT",
        `Webhook path ${path} is the interactions endpoint, which only Discord's signed interactions use`,
      );
    if (path === this.#eventsPath)
      throw new Discord0Error(
        "PATH_CONFLICT",
        `Webhook path ${path} is the events endpoint, where Discord sends app.event() webhook events`,
      );
    if (this.#webhooks.has(path))
      throw new Discord0Error("PATH_CONFLICT", `Duplicate webhook: ${path}`, {
        fix: "Register one webhook per path, and branch on the request inside its handler.",
      });
  }

  #menu(
    type: ApplicationCommandType.User | ApplicationCommandType.Message,
    config: string | ContextMenuConfig,
    run: MenuHandler,
  ): void {
    this.#assertOpen();
    const input = typeof config === "string" ? { name: config } : config;
    this.#addTop([
      { kind: "menu", data: structuredClone({ ...input, type }), run },
    ]);
  }

  /** Adds top-level commands after checking them all, so a failure adds none. */
  #addTop(nodes: TopLevel<CommandRun>[]): void {
    this.#checkTop(nodes);
    for (const node of nodes) {
      const type = node.data.type ?? ApplicationCommandType.ChatInput;
      this.#top.set(commandKey(type, node.data.name), node);
      for (const [key, leaf] of leaves(node)) this.#index.set(key, leaf);
    }
  }

  /** Throws on duplicate names or too many commands of one type. */
  #checkTop(nodes: readonly TopLevel<CommandRun>[]): void {
    const keys = new Set(this.#top.keys());
    for (const node of nodes) {
      const type = node.data.type ?? ApplicationCommandType.ChatInput;
      const key = commandKey(type, node.data.name);
      if (keys.has(key))
        throw new Discord0Error(
          "DUPLICATE_COMMAND",
          `Duplicate command: ${node.data.name}`,
        );
      keys.add(key);
    }
    for (const [type, max] of Object.entries(limits.commands)) {
      const count = [...keys].filter((key) =>
        key.startsWith(`${type}:`),
      ).length;
      if (count > max)
        throw new Discord0Error(
          "TOO_MANY_COMMANDS",
          `${count} ${commandKinds[type]} commands exceed Discord's limit of ${max}`,
        );
    }
  }

  #mount(config: RouteConfig | undefined, sub: Discord): void {
    if (sub === this)
      throw new Discord0Error("INVALID_MOUNT", "An app cannot mount itself");
    if (sub.#hasLifecycleHook)
      throw new Discord0Error(
        "SUB_APP_CONFIGURED",
        "The sub-app sets lifecycle hooks (beforeHandle, afterHandle, or onError), which only the main app may set",
      );
    if (Reflect.ownKeys(sub.#options).length)
      throw new Discord0Error(
        "SUB_APP_CONFIGURED",
        `The sub-app was built with constructor options (${Reflect.ownKeys(sub.#options).map(String).join(", ")}), which only the main app may set`,
      );
    const subTop = [...sub.#top.values()];
    let nodes: TopLevel<CommandRun>[] = subTop;
    let prefix = "";
    if (config) {
      const menus = subTop.filter((node) => node.kind === "menu");
      if (menus.length)
        throw new Discord0Error(
          "MOUNT_CONTEXT_MENU",
          `The sub-app has context menu commands (${menus.map((m) => m.data.name).join(", ")}), which Discord does not allow as subcommands`,
        );
      checkName(config.name, "command");
      checkDescription(config.description, `/${config.name}`);
      if ("options" in config || "type" in config)
        throw new Discord0Error(
          "INVALID_MOUNT",
          "A mount takes its options from the sub-app, so its config cannot set options or type",
        );
      const children = subTop as Node<CommandRun>[];
      checkChildren(children, [config.name]);
      const branch: Branch<CommandRun> = {
        kind: "branch",
        data: structuredClone({ ...config }) as CommandData,
        children: [...children],
      };
      nodes = [branch];
      prefix = config.name;
    }
    for (const node of nodes)
      if (node.kind !== "menu") checkSize(toCommandData(node));
    this.#checkTop(nodes);

    const autocomplete: [string, AutocompleteHandler][] = [];
    for (const [path, handler] of sub.#autocomplete) {
      const full = prefix ? `${prefix} ${path}` : path;
      if (this.#autocomplete.has(full))
        throw new Discord0Error(
          "DUPLICATE_AUTOCOMPLETE",
          `Duplicate autocomplete: ${full}`,
        );
      autocomplete.push([full, handler]);
    }
    const components = this.#components.clone();
    for (const { customId, handler } of sub.#componentList)
      components.add(customIdPattern(customId), handler);
    const modals = this.#modals.clone();
    for (const { customId, handler } of sub.#modalList)
      modals.add(customIdPattern(customId), handler);
    for (const name of sub.#tasks.keys())
      if (this.#tasks.has(name))
        throw new Discord0Error("DUPLICATE_TASK", `Duplicate task: ${name}`);
    for (const path of sub.#webhooks.keys()) this.#checkWebhookPath(path);

    // Everything is checked; commit.
    this.#addTop(nodes);
    for (const [path, handler] of autocomplete)
      this.#autocomplete.set(path, handler);
    this.#components = components;
    this.#modals = modals;
    this.#componentList.push(...sub.#componentList);
    this.#modalList.push(...sub.#modalList);
    for (const [name, task] of sub.#tasks) this.#tasks.set(name, task);
    for (const [path, entry] of sub.#webhooks) this.#webhooks.set(path, entry);
    for (const [type, handlers] of sub.#events)
      this.#events.set(type, [...(this.#events.get(type) ?? []), ...handlers]);
  }

  async #route(
    interaction: APIInteraction,
    respond: Respond,
    handling: InteractionHandlingOptions,
    rest: () => DiscordREST,
  ): Promise<void> {
    switch (interaction.type) {
      case InteractionType.Ping:
        return respond({ type: InteractionResponseType.Pong });
      case InteractionType.ApplicationCommand:
        if (await this.#command(interaction, respond, handling, rest)) return;
        break;
      case InteractionType.ApplicationCommandAutocomplete: {
        const path = interactionPaths(interaction.data).find(({ path }) =>
          this.#autocomplete.has(path),
        );
        return handleAutocomplete(
          new AutocompleteContext(interaction, respond),
          path && this.#autocomplete.get(path.path),
          handling,
        );
      }
      case InteractionType.MessageComponent: {
        const match = this.#components.match(interaction.data.custom_id);
        if (!match) break;
        const ctx = new ComponentContext(
          interaction,
          rest,
          respond,
          match.params,
        );
        return handleMessage(ctx, () => match.handler(ctx), handling);
      }
      case InteractionType.ModalSubmit: {
        const match = this.#modals.match(interaction.data.custom_id);
        if (!match) break;
        const ctx = new ModalContext(interaction, rest, respond, match.params);
        return handleMessage(ctx, () => match.handler(ctx), handling);
      }
    }
    await respond({
      type: InteractionResponseType.ChannelMessageWithSource,
      data: { content: this.#messages.unavailable, flags: 64 },
    });
  }

  /** Runs the command for `interaction`, resolving its subcommand path first. */
  async #command(
    interaction: APIApplicationCommandInteraction,
    respond: Respond,
    handling: InteractionHandlingOptions,
    rest: () => DiscordREST,
  ): Promise<boolean> {
    if (interaction.data.type !== ApplicationCommandType.ChatInput) {
      const menu = this.#index.get(
        commandKey(interaction.data.type, interaction.data.name),
      );
      if (!menu) return false;
      const ctx = new CommandContext(interaction, rest, respond);
      await handleMessage(ctx, () => (menu.run as MenuHandler)(ctx), handling);
      return true;
    }
    // The data discriminator above establishes the chat input interaction.
    const chat = interaction as APIChatInputApplicationCommandInteraction;
    // Deepest match first: a leaf may still define its own subcommand options.
    for (const { path, options } of interactionPaths(chat.data)) {
      const leaf = this.#index.get(
        commandKey(ApplicationCommandType.ChatInput, path),
      );
      if (!leaf) continue;
      const ctx = new CommandContext(chat, rest, respond, () =>
        parseOptions(leaf.data.options ?? [], options),
      );
      await handleMessage(
        ctx,
        () => {
          // Parse before the handler so invalid input never reaches it.
          void ctx.options;
          return (leaf.run as SlashHandler)(ctx);
        },
        handling,
      );
      return true;
    }
    return false;
  }

  #invokeHook(run: () => unknown): Promise<void> | undefined {
    try {
      const result = run();
      if (result !== undefined)
        return Promise.resolve(result).then(
          () => {},
          () => {},
        );
    } catch {
      /* Logging and metrics must not prevent an acknowledgement. */
    }
  }
}
