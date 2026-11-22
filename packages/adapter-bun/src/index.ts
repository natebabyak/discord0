import { constants } from "node:os";

import type { FetchApplication } from "discord0";

/** A `Bun.serve` handler that also reports when deferred work has finished. */
export interface BunHandler {
  fetch(request: Request): Response | Promise<Response>;
  /** Resolves once every `waitUntil` promise so far, and any they add, has settled. */
  idle(): Promise<void>;
}

/**
 * Serve an app with `Bun.serve(bun(app))`, or `export default bun(app)` and
 * run the file with `bun`. The process is long-lived, so `waitUntil` work just
 * runs; `idle()` lets a shutdown wait for it before exiting.
 */
export function bun(app: FetchApplication): BunHandler {
  const pending = new Set<Promise<void>>();
  const waitUntil = (promise: Promise<void>) => {
    const tracked: Promise<void> = promise
      .catch(console.error)
      .finally(() => pending.delete(tracked));
    pending.add(tracked);
  };
  return {
    fetch: (request) => app.fetch(request, { waitUntil }),
    async idle() {
      while (pending.size) await Promise.all(pending);
    },
  };
}

export interface ServeOptions {
  /** Default: `$PORT`, or 3000. Pass 0 for a random free port. */
  port?: number;
  /** Default: every interface. */
  hostname?: string;
  /** Signals that shut the server down gracefully. Pass `false` to handle them yourself. */
  signals?: NodeJS.Signals[] | false;
}

export interface DiscordServer {
  server: Bun.Server<undefined>;
  url: URL;
  /** Stop accepting requests, then wait for in-flight requests and `waitUntil` work. */
  close(): Promise<void>;
}

/**
 * Start a server for the app. On SIGINT or SIGTERM it stops accepting requests,
 * waits for deferred replies to finish, then exits; a second signal exits at once.
 */
export async function serve(
  app: FetchApplication,
  {
    port = Number(process.env.PORT || 3000),
    hostname,
    signals = ["SIGINT", "SIGTERM"],
  }: ServeOptions = {},
): Promise<DiscordServer> {
  const handler = bun(app);
  const server = Bun.serve({
    port,
    ...(hostname ? { hostname } : {}),
    fetch: handler.fetch,
  });
  let closing: Promise<void> | undefined;
  const close = () =>
    (closing ??= (async () => {
      await server.stop();
      await handler.idle();
    })());
  const shutdown = async (signal: NodeJS.Signals) => {
    for (const name of signals || []) process.off(name, shutdown);
    await close();
    // Exit as the signal would, after stdout flushes.
    process.exit(128 + constants.signals[signal]);
  };
  for (const name of signals || []) process.on(name, shutdown);
  const url = new URL(server.url);
  console.log(
    `Discord interactions listening at ${new URL("/interactions", url)}`,
  );
  return { server, url, close };
}

export { default } from "./adapter";
