import { waitUntil } from "@vercel/functions";
import type { FetchApplication, TaskApplication } from "discord0";

/** A Vercel Fetch function that keeps deferred replies alive with `waitUntil`. */
export function vercel(app: FetchApplication) {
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
