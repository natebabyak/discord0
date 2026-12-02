import { constants } from "node:os";

import type {
  EventsData,
  FetchApplication,
  TaskApplication,
  WebhookData,
} from "discord0";

/**
 * `Bun.serve` handler returned by {@link bun}, with an `idle()` method that
 * resolves once all `waitUntil` deferred work has settled.
 *
 * @see [Use it in your own Bun server](https://discord0.babyak.dev/adapters/bun/#use-it-in-your-own-server)
 */
export interface BunHandler {
  fetch(request: Request): Response | Promise<Response>;
  /** Resolves once every `waitUntil` promise so far, and any they add, has settled. */
  idle(): Promise<void>;
}

/**
 * Wraps a `Discord` app for `Bun.serve(bun(app))` or `export default bun(app)`.
 * Call `handler.idle()` during graceful shutdown to wait for deferred replies.
 *
 * @example
 * ```ts
 * import { bun } from "@discord0/adapter-bun";
 * import app from "./index";
 *
 * Bun.serve(bun(app));
 * ```
 *
 * @see [Use it in your own Bun server](https://discord0.babyak.dev/adapters/bun/#use-it-in-your-own-server)
 */
export function bun(app: FetchApplication): BunHandler {
  const pending = new Set<Promise<void>>();
  const waitUntil = (promise: Promise<void>) => {
    const tracked: Promise<void> = promise
      .catch(console.error)
      .finally(() => pending.delete(tracked));
    pending.add(tracked);
  };
  return {
    fetch: (request) => app.fetch(request, { waitUntil }),
    async idle() {
      while (pending.size) await Promise.all(pending);
    },
  };
}

/**
 * Handle returned by {@link scheduleTasks} to stop `Bun.cron` schedules and
 * wait for in-flight task runs to settle on shutdown.
 *
 * @see [Bun scheduled tasks](https://discord0.babyak.dev/adapters/bun/#scheduled-tasks)
 */
export interface TaskScheduler {
  /** Stop scheduling new runs. */
  stop(): void;
  /** Resolves once every run in progress has finished. */
  idle(): Promise<void>;
}

/**
 * Runs an app's `app.task()` schedules in-process with `Bun.cron`, honoring
 * each task's IANA time zone. Run this in only one replica when scaling
 * horizontally.
 *
 * @example
 * ```ts
 * import { scheduleTasks } from "@discord0/adapter-bun";
 * import app from "./index";
 *
 * const scheduler = scheduleTasks(app);
 * ```
 *
 * @see [Bun scheduled tasks](https://discord0.babyak.dev/adapters/bun/#scheduled-tasks)
 */
export function scheduleTasks(
  app: TaskApplication,
  {
    onError = (error, name) =>
      console.error(`Scheduled task ${name} failed:`, error),
  }: { onError?: (error: unknown, name: string) => void } = {},
): TaskScheduler {
  const running = new Set<Promise<void>>();
  const jobs = app.tasks.map((task) =>
    Bun.cron(
      task.expression,
      () => {
        const run: Promise<void> = app
          .runTask(task.name)
          .catch((error: unknown) => onError(error, task.name))
          .finally(() => running.delete(run));
        running.add(run);
        // Bun schedules the next run once this settles.
        return run;
      },
      { tz: task.timezone },
    ),
  );
  // The schedule alone shouldn't keep the process alive.
  for (const job of jobs) job.unref();
  return {
    stop() {
      for (const job of jobs) job.stop();
    },
    async idle() {
      while (running.size) await Promise.all(running);
    },
  };
}

function hasTasks(
  app: FetchApplication,
): app is FetchApplication & TaskApplication {
  const candidate = app as Partial<TaskApplication>;
  return (
    Array.isArray(candidate.tasks) && typeof candidate.runTask === "function"
  );
}

/**
 * Returns `true` unless `DISCORD0_TASKS` (or `value`) is `"off"`, `"false"`,
 * or `"0"`.
 *
 * @see [Bun scheduled tasks](https://discord0.babyak.dev/adapters/bun/#scheduled-tasks)
 */
export const tasksEnabled = (value = process.env.DISCORD0_TASKS) =>
  !["off", "false", "0"].includes(value?.trim().toLowerCase() ?? "");

/**
 * Options for {@link serve} on Bun (`port`, `hostname`, shutdown `signals`,
 * and in-process `tasks`).
 *
 * @see [Bun adapter](https://discord0.babyak.dev/adapters/bun/)
 */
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

/**
 * Running Bun server handle returned by {@link serve}.
 *
 * @see [Bun adapter](https://discord0.babyak.dev/adapters/bun/)
 */
export interface DiscordServer {
  server: Bun.Server<undefined>;
  url: URL;
  /** Stop accepting requests and scheduling tasks, then wait for in-flight requests, `waitUntil` work, and task runs. */
  close(): Promise<void>;
}

/**
 * Starts a standalone Bun server for `app` with graceful SIGINT/SIGTERM
 * shutdown (draining in-flight requests, deferred replies, and scheduled tasks).
 *
 * @example
 * ```ts
 * import { serve } from "@discord0/adapter-bun";
 * import app from "./index";
 *
 * await serve(app, { port: 3000 });
 * ```
 *
 * @see [Bun adapter](https://discord0.babyak.dev/adapters/bun/)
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
  const handler = bun(app);
  const server = Bun.serve({
    port,
    ...(hostname ? { hostname } : {}),
    fetch: handler.fetch,
  });
  const scheduler =
    tasks && hasTasks(app) && app.tasks.length
      ? Object.assign(scheduleTasks(app), { count: app.tasks.length })
      : undefined;
  let closing: Promise<void> | undefined;
  const close = () =>
    (closing ??= (async () => {
      scheduler?.stop();
      await server.stop();
      await Promise.all([handler.idle(), scheduler?.idle()]);
    })());
  const shutdown = async (signal: NodeJS.Signals) => {
    for (const name of signals || []) process.off(name, shutdown);
    await close();
    // Exit as the signal would, after stdout flushes.
    process.exit(128 + constants.signals[signal]);
  };
  for (const name of signals || []) process.on(name, shutdown);
  const url = new URL(server.url);
  console.log(
    `Discord interactions listening at ${new URL(app.interactionsPath ?? "/interactions", url)}`,
  );
  const { webhooks } = app as { webhooks?: readonly WebhookData[] };
  for (const webhook of Array.isArray(webhooks) ? webhooks : [])
    console.log(`Webhook listening at ${new URL(webhook.path, url)}`);
  const { events } = app as { events?: EventsData };
  if (events?.path)
    console.log(`Webhook events listening at ${new URL(events.path, url)}`);
  if (scheduler) {
    const { count: length } = scheduler;
    console.log(
      `Running ${length === 1 ? "1 scheduled task" : `${length} scheduled tasks`} in this process; set DISCORD0_TASKS=off in other replicas`,
    );
  }
  return { server, url, close };
}

export { default } from "./adapter";
