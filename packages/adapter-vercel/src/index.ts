import { waitUntil } from "@vercel/functions";
import {
  applyHostDefaults,
  type FetchApplication,
  type TaskApplication,
} from "discord0";

/**
 * Default `autoDeferAfterMs` (1000ms) applied on Vercel Functions when left
 * unset on `new Discord()`, leaving room for cold starts inside Discord's 3s
 * acknowledgement window.
 *
 * @see [Vercel deferred work](https://discord0.babyak.dev/adapters/vercel/#deferred-work)
 */
export const defaultAutoDeferAfterMs = 1000;

/**
 * Wraps a `Discord` app into a Vercel Fetch function that keeps deferred
 * replies alive with `@vercel/functions`'s `waitUntil`.
 *
 * @example
 * ```ts
 * import { vercel } from "@discord0/adapter-vercel";
 * import app from "./index";
 *
 * export default vercel(app);
 * ```
 *
 * @see [Vercel Functions adapter](https://discord0.babyak.dev/adapters/vercel/)
 */
export function vercel(app: FetchApplication) {
  applyHostDefaults(app, { autoDeferAfterMs: defaultAutoDeferAfterMs });
  return {
    fetch(request: Request) {
      return app.fetch(request, { waitUntil });
    },
  };
}

/**
 * Query parameter name (`"task"`) used in generated Vercel Cron Job paths
 * (`/api/tasks?task=<name>`).
 *
 * @see [Vercel scheduled tasks](https://discord0.babyak.dev/adapters/vercel/#scheduled-tasks)
 */
export const taskParameter = "task";

/**
 * Creates a Vercel Fetch function for Cron Jobs that verifies
 * `Authorization: Bearer $CRON_SECRET` and runs the task named by `?task=<name>`.
 *
 * @example
 * ```ts
 * import { vercelTasks } from "@discord0/adapter-vercel";
 * import app from "./index";
 *
 * export default vercelTasks(app);
 * ```
 *
 * @see [Vercel scheduled tasks](https://discord0.babyak.dev/adapters/vercel/#scheduled-tasks)
 */
export function vercelTasks(
  app: TaskApplication,
  secret: () => string | undefined = () => process.env.CRON_SECRET,
) {
  return {
    async fetch(request: Request) {
      const expected = secret();
      if (!expected)
        return new Response("Set CRON_SECRET to run scheduled tasks", {
          status: 503,
        });
      if (request.headers.get("authorization") !== `Bearer ${expected}`)
        return new Response("Unauthorized", { status: 401 });
      const name = new URL(request.url).searchParams.get(taskParameter);
      if (!name || !app.tasks.some((task) => task.name === name))
        return new Response("Unknown task", { status: 404 });
      await app.runTask(name);
      return new Response(null, { status: 204 });
    },
  };
}

export { default } from "./adapter";
