import { waitUntil } from "@vercel/functions";
import type { FetchApplication } from "discord0";

/** A Vercel Fetch function that keeps deferred replies alive with `waitUntil`. */
export function vercel(app: FetchApplication) {
  return {
    fetch(request: Request) {
      return app.fetch(request, { waitUntil });
    },
  };
}

export { default } from "./adapter";
