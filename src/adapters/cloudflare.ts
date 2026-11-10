import type { AppExecutionContext, FetchApplication } from "../http/types";

/** A module Worker; factories can supply explicit credentials from bindings. */
export function cloudflareAdapter<Env = unknown>(
  application: FetchApplication | ((env: Env) => FetchApplication),
) {
  return {
    fetch(request: Request, env: Env, execution: AppExecutionContext) {
      const app =
        typeof application === "function" ? application(env) : application;
      return app.fetch(request, {
        waitUntil: (promise) => execution.waitUntil(promise),
      });
    },
  };
}
