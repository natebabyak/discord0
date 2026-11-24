import {
  type AppExecutionContext,
  applyHostDefaults,
  Discord0Error,
  type FetchApplication,
  type TaskApplication,
} from "discord0";

/**
 * Default `autoDeferAfterMs` (500ms) applied on Netlify Functions when left
 * unset on `new Discord()`, leaving room for cold starts inside Discord's 3s
 * acknowledgement window.
 *
 * @see [Netlify deferred work](https://discord0.babyak.dev/adapters/netlify/#deferred-work)
 */
export const defaultAutoDeferAfterMs = 500;

/**
 * Wraps a `Discord` app into a Netlify Function handler. Export
 * `config = { path: "/interactions" }` beside it (or an array of paths when
 * serving webhooks).
 *
 * @example
 * ```ts
 * import { netlify } from "@discord0/adapter-netlify";
 * import app from "./index";
 *
 * export default netlify(app);
 * export const config = { path: "/interactions" };
 * ```
 *
 * @see [Netlify Functions adapter](https://discord0.babyak.dev/adapters/netlify/)
 */
export function netlify(app: FetchApplication) {
  applyHostDefaults(app, { autoDeferAfterMs: defaultAutoDeferAfterMs });
  return (request: Request, context: AppExecutionContext) =>
    app.fetch(request, { waitUntil: (promise) => context.waitUntil(promise) });
}

/**
 * Wraps one scheduled task from `app` into a Netlify Scheduled Function.
 * Export `config = { schedule: "<cron>" }` beside it.
 *
 * @example
 * ```ts
 * import { netlifyTask } from "@discord0/adapter-netlify";
 * import app from "./index";
 *
 * export default netlifyTask(app, "standup");
 * export const config = { schedule: "0 13 * * 1-5" };
 * ```
 *
 * @see [Netlify scheduled tasks](https://discord0.babyak.dev/adapters/netlify/#scheduled-tasks)
 */
export function netlifyTask(app: FetchApplication, name: string) {
  return async () => {
    const tasks = app as FetchApplication & Partial<TaskApplication>;
    if (typeof tasks.runTask !== "function")
      throw new Discord0Error(
        "NO_SCHEDULED_TASK",
        `Netlify ran the scheduled function for ${name}, but the app has no scheduled tasks to run`,
      );
    await tasks.runTask(name);
    return new Response(null, { status: 204 });
  };
}

export { default } from "./adapter";
