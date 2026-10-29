import type { InteractionEndpoint } from "../interactions/router-types";
import { createInteractionHandler } from "./create-interaction-handler";
import type { ServerOptions } from "./types";

export function serve(router: InteractionEndpoint, options: ServerOptions) {
  return Bun.serve({
    port: options.port ?? 3000,
    fetch: createInteractionHandler(router, options),
  });
}

export type RunningServer = ReturnType<typeof serve>;
