import type { AppExecutionContext, FetchApplication } from "../http/types";

/** Pass waitUntil from @vercel/functions; the core has no provider dependencies. */
export function vercelAdapter(
  app: FetchApplication,
  waitUntil: AppExecutionContext["waitUntil"],
) {
  return {
    fetch(request: Request) {
      return app.fetch(request, { waitUntil });
    },
  };
}
