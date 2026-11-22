import { waitUntil } from "@vercel/functions";
import {
  applyHostDefaults,
  type FetchApplication,
  type TaskApplication,
} from "discord0";

/**
 * Cold starts often use ~0.7–1.6s before the handler runs (see deferred-work
 * guide). Defer sooner than the global 2000ms default so Discord's 3s window
 * still has room for the acknowledgement.
 */
export const defaultAutoDeferAfterMs = 1000;

/** A Vercel Fetch function that keeps deferred replies alive with `waitUntil`. */
export function vercel(app: FetchApplication) {
  applyHostDefaults(app, { autoDeferAfterMs: defaultAutoDeferAfterMs });
  return {
    fetch(request: Request) {
      return app.fetch(request, { waitUntil });
    },
  };
}

/** The query parameter naming the task in each generated cron path. */
export const taskParameter = "task";

/**
 * A Vercel Fetch function for Cron Jobs. Each cron path names a task as
 * `?task=<name>`; Vercel sends `Authorization: Bearer $CRON_SECRET`, and
 * requests without it are refused, so set `CRON_SECRET` in the project.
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
