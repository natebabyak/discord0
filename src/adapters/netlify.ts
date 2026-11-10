import type { AppExecutionContext, FetchApplication } from "../http/types";

export function netlifyAdapter(app: FetchApplication) {
  return (request: Request, context: AppExecutionContext) =>
    app.fetch(request, { waitUntil: (promise) => context.waitUntil(promise) });
}
