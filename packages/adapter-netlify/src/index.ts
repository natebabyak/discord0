import type {
  AppExecutionContext,
  FetchApplication,
  TaskApplication,
} from "discord0";

/**
 * A Netlify function; export `config = { path: "/interactions" }` beside it,
 * with an array of paths when the app has webhook routes.
 */
export function netlify(app: FetchApplication) {
  return (request: Request, context: AppExecutionContext) =>
    app.fetch(request, { waitUntil: (promise) => context.waitUntil(promise) });
}

/**
 * A Netlify scheduled function that runs one task; export
 * `config = { schedule: "<cron>" }` beside it. Netlify posts the next run time
 * in the body, so the task sees the current time as its scheduled time.
 */
export function netlifyTask(app: FetchApplication, name: string) {
  return async () => {
    const tasks = app as FetchApplication & Partial<TaskApplication>;
    if (typeof tasks.runTask !== "function")
      throw new Error("The app has no scheduled tasks to run");
    await tasks.runTask(name);
    return new Response(null, { status: 204 });
  };
}

export { default } from "./adapter";
