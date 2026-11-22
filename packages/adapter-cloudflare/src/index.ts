import type { AppExecutionContext, FetchApplication } from "discord0";

/**
 * A module Worker. Pass a factory to build the app from explicit bindings;
 * it runs per request, so cache the app yourself to share rate limits.
 */
export function cloudflare<Env = unknown>(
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

export { default } from "./adapter";
