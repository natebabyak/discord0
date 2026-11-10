import { createInteractionHandler } from "../http/create-interaction-handler";
import type { AppExecutionContext } from "../http/types";
import type { HttpFeatureOptions } from "./contracts/http";
import { interactionsContract } from "./contracts/interactions";
import { defineFeature } from "./define";

export function httpFeature(options: HttpFeatureOptions = {}) {
  return defineFeature({
    name: "http",
    requires: [interactionsContract],
    create: ({ router }) => {
      let handler: ReturnType<typeof createInteractionHandler> | undefined;
      return {
        fetch(
          request: Request,
          execution?: AppExecutionContext,
        ): Promise<Response> {
          if (!handler) {
            const publicKey =
              options.publicKey ??
              globalThis.process?.env.DISCORD_PUBLIC_KEY ??
              globalThis.process?.env.PUBLIC_KEY;
            if (!publicKey)
              throw new Error(
                "Pass publicKey to httpFeature or set PUBLIC_KEY before serving interactions",
              );
            handler = createInteractionHandler(router, {
              ...options,
              publicKey,
            });
          }
          return handler(request, execution);
        },
      };
    },
  });
}
export type { HttpFeatureAPI, HttpFeatureOptions } from "./contracts/http";
