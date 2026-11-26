import {
  type APIInteraction,
  type APIMessage,
  InteractionResponseType,
  MessageFlags,
} from "discord-api-types/v10";

import type { ModalData } from "../components/create-modal";
import type { Discord } from "../discord";
import { Discord0Error } from "../errors";
import type {
  AutocompleteChoices,
  EditMessageData,
  InteractionResponse,
  MessageData,
} from "../interactions/types";
import { createREST } from "../rest/create-rest";
import { type TestingInfo, testingKey } from "../rest/internal";
import type { CreateMessageData } from "../tasks/context";
import type { RunTaskOptions } from "../tasks/types";
import {
  buildAutocomplete,
  buildCommand,
  buildComponent,
  buildModalSubmit,
  type ComponentInit,
  type InteractionInit,
  type ModalSubmitInit,
  type OptionValue,
  testMessage,
} from "./build";
import { type SignInit, signRequest, testKeys } from "./sign";

/**
 * Recorded REST API call made by the app during a test run (intercepted in
 * memory without hitting Discord).
 *
 * @see [Faking Discord's answers](https://discord0.babyak.dev/guides/testing/#faking-discords-answers)
 */
export interface RESTCall {
  method: string;
  /** The path after `/api/v10`, such as `/channels/123/messages`. */
  path: string;
  query: Record<string, string>;
  /** The JSON body (`payload_json` for uploads), or `undefined` without one. */
  body: unknown;
  /** Files sent with an upload. */
  files: File[];
}

/**
 * Custom REST interceptor passed as `createTestClient(app, { rest })`. Return
 * a `Response`, a JSON-serializable value, or `undefined` to fall through to
 * the default fake, or a Promise of one of them. The default fake answers
 * the `/webhooks/{id}/{token}` routes, such as those `c.editReply()` and
 * `c.followUp()` use, and `POST /channels/{id}/messages`. It answers other
 * routes with `404`.
 *
 * @see [Faking Discord's answers](https://discord0.babyak.dev/guides/testing/#faking-discords-answers)
 */
export type RESTStub = (call: RESTCall) => unknown;

/**
 * Options for {@link createTestClient}.
 *
 * @see [Testing](https://discord0.babyak.dev/guides/testing/)
 */
export interface TestClientOptions {
  /**
   * How `command()`, `component()`, `modal()`, and `autocomplete()` send
   * interactions: `"fetch"` signs a request for `app.fetch`, as Discord would,
   * and `"dispatch"` hands the payload to `app.dispatch` (default: `"fetch"`).
   */
  transport?: "fetch" | "dispatch";
  /** Answers REST calls before the default fake does, such as to fail one. */
  rest?: RESTStub;
  /** Defaults for every interaction the client builds. */
  interaction?: InteractionInit;
}

/**
 * Plain-data summary returned by `client.command()`, `client.component()`,
 * `client.modal()`, `client.autocomplete()`, `client.send()`,
 * `client.fetch()`, and `client.dispatch()`.
 *
 * @see [Results](https://discord0.babyak.dev/guides/testing/#results)
 */
export interface InteractionResult {
  interaction: APIInteraction;
  /** The HTTP status from `app.fetch`. Through `dispatch`, 200, or 500 when handling failed. */
  status: number;
  /** The inline interaction response, or `undefined` if the request failed. */
  response: InteractionResponse | undefined;
  /** Whether the response was a deferral, by the handler or automatically. */
  deferred: boolean;
  /** Whether the initial response is ephemeral, so only the user sees the reply. */
  ephemeral: boolean;
  /**
   * The message the user sees: the inline reply or update with every edit
   * applied, or `undefined` if there is none or it was deleted.
   */
  reply: MessageData | undefined;
  /** Bodies of `c.editReply()` calls, including a reply after a deferral. */
  edits: EditMessageData[];
  /** Bodies of `c.followUp()` calls. */
  followUps: MessageData[];
  /** Autocomplete choices sent, if the response was autocomplete. */
  choices: AutocompleteChoices | undefined;
  /** The modal shown, if the response opened one. */
  modal: ModalData | undefined;
  /** REST calls made with this interaction's token, in order. */
  calls: RESTCall[];
  /** Errors the app reported while handling it, such as a handler throwing. */
  errors: unknown[];
}

/**
 * Plain-data summary returned by `client.runTask()`: the messages posted with
 * `c.send()` and the REST calls made during the run.
 *
 * @see [Testing](https://discord0.babyak.dev/guides/testing/)
 */
export interface TaskResult {
  /** Messages posted with `c.send()`, in order. */
  messages: { channelId: string; data: CreateMessageData }[];
  /** REST calls made during the run, in order. */
  calls: RESTCall[];
}

interface Tracked {
  interaction: APIInteraction;
  calls: RESTCall[];
  errors: unknown[];
  /** The original response message as Discord would hold it. */
  original: Record<string, unknown> | undefined;
}

const webhookRoute =
  /^\/webhooks\/(\d+)\/([^/]+)(?:\/messages\/(@original|\d+))?$/;
const callbackRoute = /^\/interactions\/(\d+)\/([^/]+)\/callback$/;
const channelMessages = /^\/channels\/(\d+)\/messages$/;

async function readCall(request: Request): Promise<RESTCall> {
  const url = new URL(request.url);
  const call: RESTCall = {
    method: request.method,
    path: url.pathname.replace(/^\/api\/v10/, ""),
    query: Object.fromEntries(url.searchParams),
    body: undefined,
    files: [],
  };
  const type = request.headers.get("content-type") ?? "";
  if (type.startsWith("multipart/form-data")) {
    const form = await request.formData();
    for (const [name, value] of form) {
      if (name === "payload_json" && typeof value === "string")
        call.body = JSON.parse(value);
      else if (typeof value !== "string") call.files.push(value);
    }
  } else {
    const text = await request.text();
    if (text) call.body = type.includes("json") ? JSON.parse(text) : text;
  }
  return call;
}

function initialOriginal(
  response: InteractionResponse | undefined,
): Record<string, unknown> | undefined {
  if (!response) return undefined;
  switch (response.type) {
    case InteractionResponseType.ChannelMessageWithSource:
    case InteractionResponseType.UpdateMessage:
      return { ...(response.data as object) };
    case InteractionResponseType.DeferredChannelMessageWithSource:
    case InteractionResponseType.DeferredMessageUpdate:
      return {};
    default:
      return undefined;
  }
}

/**
 * Creates a {@link TestClient} that sends interactions and scheduled tasks to
 * a `Discord` app offline, recording replies, edits, follow-ups, and REST calls
 * with no Discord and no network.
 *
 * @example
 * ```ts
 * import { createTestClient } from "discord0/testing";
 * import app from "./index";
 *
 * const client = createTestClient(app);
 * const result = await client.command("ping");
 * result.reply?.content; // "Pong!"
 * ```
 *
 * The client attaches to the app the first time it sends something, so use
 * one client per app at a time.
 *
 * @see [Testing](https://discord0.babyak.dev/guides/testing/)
 */
export function createTestClient(
  app: Discord,
  options: TestClientOptions = {},
): TestClient {
  return new TestClient(app, options);
}

/**
 * Offline test client returned by {@link createTestClient}. Simulates slash
 * commands, components, modals, autocomplete, scheduled tasks, and signed HTTP
 * requests against a `Discord` app. The constructor throws
 * `INVALID_TEST_INPUT` when `app` isn't a `Discord` app.
 *
 * @see [Testing](https://discord0.babyak.dev/guides/testing/)
 */
export class TestClient {
  readonly #app: Discord;
  readonly #options: TestClientOptions;
  readonly #records = new Map<string, Tracked>();
  readonly #calls: RESTCall[] = [];
  /** Calls of task runs in progress; calls without a token go to each. */
  readonly #runs = new Set<RESTCall[]>();
  readonly #rest;

  constructor(app: Discord, options: TestClientOptions = {}) {
    if (typeof (app as Partial<Discord>)?.[testingKey] !== "function")
      throw new Discord0Error(
        "INVALID_TEST_INPUT",
        "createTestClient() takes a Discord app",
        {
          fix: "Pass the app itself, usually the entry point's default export: createTestClient(app).",
        },
      );
    this.#app = app;
    this.#options = options;
    this.#rest = createREST({
      token: "discord0-test-token",
      fetch: (request) => this.#handle(request),
    });
  }

  /** Every REST call the app made through this client, in order. */
  get calls(): readonly RESTCall[] {
    return this.#calls;
  }

  /** The test public key in hex, which signed requests verify against. */
  async publicKey(): Promise<string> {
    return (await testKeys()).publicKey;
  }

  /** Runs a slash command, such as `"choose"` or `"ticket open"`. */
  async command(
    path: string,
    values: Record<string, OptionValue> = {},
    init?: InteractionInit,
  ): Promise<InteractionResult> {
    return this.send(buildCommand(this.#app, path, values, this.#init(init)));
  }

  /** Asks for autocomplete choices while the user types into `focused`. */
  async autocomplete(
    path: string,
    values: Record<string, OptionValue>,
    focused: string,
    init?: InteractionInit,
  ): Promise<InteractionResult> {
    return this.send(
      buildAutocomplete(this.#app, path, values, focused, this.#init(init)),
    );
  }

  /** Clicks a button, or picks select menu `values`. */
  async component(
    customId: string,
    init?: ComponentInit,
  ): Promise<InteractionResult> {
    return this.send(buildComponent(customId, this.#init(init)));
  }

  /** Submits a modal; `fields` maps text input custom IDs to their values. */
  async modal(
    customId: string,
    fields: Record<string, string> = {},
    init?: ModalSubmitInit,
  ): Promise<InteractionResult> {
    return this.send(buildModalSubmit(customId, fields, this.#init(init)));
  }

  /** Sends an interaction payload with the client's transport. */
  send(interaction: APIInteraction): Promise<InteractionResult> {
    return this.#options.transport === "dispatch"
      ? this.dispatch(interaction)
      : this.fetch(interaction);
  }

  /** Signs the interaction and sends it through `app.fetch`, as Discord would. */
  async fetch(interaction: APIInteraction): Promise<InteractionResult> {
    const info = await this.#attach();
    const record = this.#track(interaction);
    const pending: Promise<void>[] = [];
    const response = await this.#app.fetch(
      await signRequest(interaction, info.path),
      { waitUntil: (completion) => void pending.push(completion) },
    );
    let body: InteractionResponse | undefined;
    if (response.status === 200) {
      body = (await response.json()) as InteractionResponse;
      record.original ??= initialOriginal(body);
    } else await response.body?.cancel();
    await Promise.all(pending);
    return this.#result(record, response.status, body);
  }

  /** Hands the interaction straight to `app.dispatch`, with no signing. */
  async dispatch(interaction: APIInteraction): Promise<InteractionResult> {
    await this.#attach();
    const record = this.#track(interaction);
    const dispatch = this.#app.dispatch(interaction);
    const seeded = dispatch.response.then((body) => {
      record.original ??= initialOriginal(body);
      return body;
    });
    // On a failure the response rejects; completion never does.
    const [response] = await Promise.allSettled([seeded, dispatch.completion]);
    return this.#result(
      record,
      response.status === "fulfilled" ? 200 : 500,
      response.status === "fulfilled" ? response.value : undefined,
    );
  }

  /** Runs a task as `app.runTask` does. Handler errors reject. */
  async runTask(name: string, options?: RunTaskOptions): Promise<TaskResult> {
    await this.#attach();
    const calls: RESTCall[] = [];
    this.#runs.add(calls);
    try {
      await this.#app.runTask(name, options);
    } finally {
      this.#runs.delete(calls);
    }
    return {
      calls,
      messages: calls.flatMap((call) => {
        const match = channelMessages.exec(call.path);
        return call.method === "POST" && match
          ? [{ channelId: match[1]!, data: call.body as CreateMessageData }]
          : [];
      }),
    };
  }

  /**
   * A POST request signed with the test key, for paths the helpers don't
   * cover, such as webhook events at `/events`. A string body is sent as is,
   * and any other body as JSON.
   */
  async sign(body: unknown, init: SignInit = {}): Promise<Request> {
    const info = await this.#attach();
    return signRequest(body, init.path ?? info.path, init.timestamp);
  }

  #init<T extends InteractionInit>(init: T | undefined): T {
    return { ...this.#options.interaction, ...init } as T;
  }

  async #attach(): Promise<TestingInfo> {
    const { publicKey } = await testKeys();
    return this.#app[testingKey]({
      rest: this.#rest,
      publicKey,
      report: (error, interaction) => {
        if ("token" in interaction)
          this.#records.get(interaction.token)?.errors.push(error);
      },
    });
  }

  #track(interaction: APIInteraction): Tracked {
    const record: Tracked = {
      interaction,
      calls: [],
      errors: [],
      original: undefined,
    };
    if ("token" in interaction) this.#records.set(interaction.token, record);
    return record;
  }

  #result(
    record: Tracked,
    status: number,
    response: InteractionResponse | undefined,
  ): InteractionResult {
    if ("token" in record.interaction)
      this.#records.delete(record.interaction.token);
    let reply = initialOriginal(response);
    const edits: EditMessageData[] = [];
    const followUps: MessageData[] = [];
    for (const call of record.calls) {
      const match = webhookRoute.exec(call.path);
      if (!match) continue;
      const original = match[3] === "@original";
      if (call.method === "PATCH" && original) {
        edits.push(call.body as EditMessageData);
        reply = { ...reply, ...(call.body as object) };
      } else if (call.method === "DELETE" && original) reply = undefined;
      else if (call.method === "POST" && !match[3])
        followUps.push(call.body as MessageData);
    }
    const data =
      response && "data" in response
        ? (response.data as Record<string, unknown> | undefined)
        : undefined;
    const flags = typeof data?.flags === "number" ? data.flags : 0;
    return {
      interaction: record.interaction,
      status,
      response,
      deferred:
        response?.type ===
          InteractionResponseType.DeferredChannelMessageWithSource ||
        response?.type === InteractionResponseType.DeferredMessageUpdate,
      ephemeral: Boolean(flags & MessageFlags.Ephemeral),
      reply:
        reply && Object.keys(reply).length ? (reply as MessageData) : undefined,
      edits,
      followUps,
      choices:
        response?.type ===
        InteractionResponseType.ApplicationCommandAutocompleteResult
          ? ((data?.choices ?? []) as AutocompleteChoices)
          : undefined,
      modal:
        response?.type === InteractionResponseType.Modal
          ? (data as ModalData)
          : undefined,
      calls: record.calls,
      errors: record.errors,
    };
  }

  async #handle(request: Request): Promise<Response> {
    const call = await readCall(request);
    this.#calls.push(call);
    const token =
      webhookRoute.exec(call.path)?.[2] ?? callbackRoute.exec(call.path)?.[2];
    const record = token ? this.#records.get(token) : undefined;
    if (record) record.calls.push(call);
    else for (const run of this.#runs) run.push(call);

    const stubbed = await this.#options.rest?.(call);
    if (stubbed instanceof Response) return stubbed;
    if (stubbed !== undefined) return Response.json(stubbed);
    return this.#fake(call, record);
  }

  /** Answers the routes the framework uses the way Discord would. */
  #fake(call: RESTCall, record: Tracked | undefined): Response {
    const webhook = webhookRoute.exec(call.path);
    const channelId =
      record && "channel_id" in record.interaction
        ? record.interaction.channel_id
        : undefined;
    const message = (fields: unknown): APIMessage =>
      testMessage({
        ...(channelId ? { channel_id: channelId } : {}),
        ...(webhook ? { webhook_id: webhook[1] } : {}),
        ...(fields as Partial<APIMessage>),
      });
    if (webhook) {
      const [, , , target] = webhook;
      if (call.method === "POST" && !target)
        return Response.json(message(call.body));
      if (call.method === "DELETE" && target)
        return new Response(null, { status: 204 });
      if (target === "@original" && record) {
        record.original ??= {};
        if (call.method === "PATCH")
          Object.assign(record.original, call.body as object);
        if (call.method === "PATCH" || call.method === "GET")
          return Response.json(message(record.original));
      }
      if (target && (call.method === "PATCH" || call.method === "GET"))
        return Response.json(message(call.body ?? {}));
    }
    const channel = channelMessages.exec(call.path);
    if (channel && call.method === "POST")
      return Response.json(
        testMessage({
          channel_id: channel[1],
          ...(call.body as Partial<APIMessage>),
        }),
      );
    return Response.json(
      {
        code: 0,
        message: `discord0/testing has no fake for ${call.method} ${call.path}; answer it with the rest option of createTestClient()`,
      },
      { status: 404 },
    );
  }
}
