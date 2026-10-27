import type { RunningServer } from "../http/serve";
import { httpContract } from "./contracts/http";
import { defineFeature } from "./define-feature";

export interface ServerFeatureOptions {
  port?: number;
}
export interface ServerFeatureAPI {
  startServer(): RunningServer;
}

export function serverFeature(options: ServerFeatureOptions = {}) {
  return defineFeature({
    name: "server",
    requires: [httpContract],
    create: ({ fetch, onShutdown }) => {
      let server: RunningServer | undefined;
      onShutdown(async () => {
        await server?.stop(true);
        server = undefined;
      });
      return {
        startServer(): RunningServer {
          server ??= Bun.serve({ port: options.port ?? 3000, fetch });
          return server;
        },
      } satisfies ServerFeatureAPI;
    },
  });
}
