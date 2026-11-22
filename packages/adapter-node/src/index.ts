import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { constants } from "node:os";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";

import type {
  EventsData,
  FetchApplication,
  TaskApplication,
  WebhookData,
} from "discord0";

import { scheduleTasks } from "./schedule";

/** A Node.js request listener that also reports when deferred work has finished. */
export interface NodeHandler {
  (request: IncomingMessage, response: ServerResponse): void;
  /** Resolves once every `waitUntil` promise so far, and any they add, has settled. */
  idle(): Promise<void>;
}

/** Rebuild the Fetch request a Node.js server received. */
export function toRequest(
  request: IncomingMessage,
  signal?: AbortSignal,
): Request {
  const encrypted =
    "encrypted" in request.socket && request.socket.encrypted === true;
  const url = new URL(
    request.url ?? "/",
    `${encrypted ? "https" : "http"}://${request.headers.host ?? "localhost"}`,
  );
  const headers = new Headers();
  const raw = request.rawHeaders;
  for (let index = 0; index < raw.length; index += 2) {
    const name = raw[index]!;
    // HTTP/2 pseudo-headers such as :path are not valid Fetch header names.
    if (!name.startsWith(":")) headers.append(name, raw[index + 1]!);
  }
  const method = request.method?.toUpperCase() ?? "GET";
  const body =
    method === "GET" || method === "HEAD"
      ? undefined
      : (Readable.toWeb(request) as ReadableStream<Uint8Array>);
  return new Request(url.href, {
    method,
    headers,
    body,
    signal,
    // Required by Fetch for a streamed request body.
    ...(body ? { duplex: "half" } : {}),
  } as RequestInit);
}

/** Write a Fetch response to a Node.js response, streaming its body. */
export async function sendResponse(
  response: Response,
  outgoing: ServerResponse,
) {
  const headers: Record<string, string | string[]> = {};
  response.headers.forEach((value, name) => {
    if (name !== "set-cookie") headers[name] = value;
  });
  const cookies = response.headers.getSetCookie();
  if (cookies.length) headers["set-cookie"] = cookies;
  outgoing.writeHead(response.status, headers);
  if (response.body)
    await pipeline(
      Readable.fromWeb(response.body as NodeReadableStream),
      outgoing,
    );
  else outgoing.end();
}

/**
 * A request listener for `http.createServer(node(app))`, or a route in an
 * Express-style server mounted before any body parser. The process is
 * long-lived, so `waitUntil` work just runs; `idle()` lets a shutdown wait for it.
 */
export function node(app: FetchApplication): NodeHandler {
  const pending = new Set<Promise<void>>();
  const waitUntil = (promise: Promise<void>) => {
    const tracked: Promise<void> = promise
      .catch(console.error)
      .finally(() => pending.delete(tracked));
    pending.add(tracked);
  };
  const handle = async (
    incoming: IncomingMessage,
    outgoing: ServerResponse,
  ) => {
    const aborted = new AbortController();
    outgoing.once("close", () => {
      if (!outgoing.writableFinished) aborted.abort();
    });
    let request: Request;
    try {
      request = toRequest(incoming, aborted.signal);
    } catch {
      // An unparseable Host header or URL.
      outgoing.writeHead(400).end();
      return;
    }
    await sendResponse(await app.fetch(request, { waitUntil }), outgoing);
  };
  const listener = (incoming: IncomingMessage, outgoing: ServerResponse) => {
    handle(incoming, outgoing).catch((error: unknown) => {
      console.error(error);
      if (!outgoing.headersSent) outgoing.writeHead(500).end();
      else outgoing.destroy();
    });
  };
  return Object.assign(listener, {
    async idle() {
      while (pending.size) await Promise.all(pending);
    },
  });
}

export interface ServeOptions {
  /** Default: `$PORT`, or 3000. Pass 0 for a random free port. */
  port?: number;
  /** Default: every interface. */
  hostname?: string;
  /** Signals that shut the server down gracefully. Pass `false` to handle them yourself. */
  signals?: NodeJS.Signals[] | false;
  /**
   * Run the app's scheduled tasks in this process (default: true, unless
   * `DISCORD0_TASKS` is `off`). Every process that runs them runs each task,
   * so turn this off in all but one replica.
   */
  tasks?: boolean;
}

export interface DiscordServer {
  server: Server;
  url: URL;
  /** Stop accepting requests and scheduling tasks, then wait for in-flight requests, `waitUntil` work, and task runs. */
  close(): Promise<void>;
}

function hasTasks(
  app: FetchApplication,
): app is FetchApplication & TaskApplication {
  const candidate = app as Partial<TaskApplication>;
  return (
    Array.isArray(candidate.tasks) && typeof candidate.runTask === "function"
  );
}

const count = (length: number) =>
  length === 1 ? "1 scheduled task" : `${length} scheduled tasks`;

/** Whether `DISCORD0_TASKS` leaves in-process tasks on. */
export const tasksEnabled = (value = process.env.DISCORD0_TASKS) =>
  !["off", "false", "0"].includes(value?.trim().toLowerCase() ?? "");

/**
 * Start a server for the app. On SIGINT or SIGTERM it stops accepting requests,
 * waits for deferred replies to finish, then exits; a second signal exits at once.
 */
export async function serve(
  app: FetchApplication,
  {
    port = Number(process.env.PORT || 3000),
    hostname,
    signals = ["SIGINT", "SIGTERM"],
    tasks = tasksEnabled(),
  }: ServeOptions = {},
): Promise<DiscordServer> {
  const handler = node(app);
  const server = createServer(handler);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, hostname, () => {
      server.off("error", reject);
      resolve();
    });
  });
  const scheduler =
    tasks && hasTasks(app) && app.tasks.length
      ? Object.assign(scheduleTasks(app), { count: app.tasks.length })
      : undefined;
  let closing: Promise<void> | undefined;
  const close = () =>
    (closing ??= (async () => {
      scheduler?.stop();
      const closed = new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
      // Keep-alive sockets would otherwise hold close() open.
      server.closeIdleConnections();
      await closed;
      await Promise.all([handler.idle(), scheduler?.idle()]);
    })());
  const shutdown = async (signal: NodeJS.Signals) => {
    for (const name of signals || []) process.off(name, shutdown);
    await close();
    // Exit as the signal would, after stdout flushes.
    process.exit(128 + constants.signals[signal]);
  };
  for (const name of signals || []) process.on(name, shutdown);
  const address = server.address() as AddressInfo;
  const host =
    !hostname || hostname === "0.0.0.0" || hostname === "::"
      ? "localhost"
      : hostname.includes(":")
        ? `[${hostname}]`
        : hostname;
  const url = new URL(`http://${host}:${address.port}/`);
  console.log(
    `Discord interactions listening at ${new URL("/interactions", url)}`,
  );
  const { webhooks } = app as { webhooks?: readonly WebhookData[] };
  for (const webhook of Array.isArray(webhooks) ? webhooks : [])
    console.log(`Webhook listening at ${new URL(webhook.path, url)}`);
  const { events } = app as { events?: EventsData };
  if (events?.path)
    console.log(`Webhook events listening at ${new URL(events.path, url)}`);
  if (scheduler)
    console.log(
      `Running ${count(scheduler.count)} in this process; set DISCORD0_TASKS=off in other replicas`,
    );
  return { server, url, close };
}

export {
  dueTasks,
  scheduleTasks,
  type ScheduleOptions,
  type TaskScheduler,
} from "./schedule";
export { default } from "./adapter";
