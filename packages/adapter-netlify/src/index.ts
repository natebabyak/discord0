import type { AppExecutionContext, FetchApplication } from "discord0";

/** A Netlify function; export `config = { path: "/interactions" }` beside it. */
export function netlify(app: FetchApplication) {
  return (request: Request, context: AppExecutionContext) =>
    app.fetch(request, { waitUntil: (promise) => context.waitUntil(promise) });
}

export { default } from "./adapter";
