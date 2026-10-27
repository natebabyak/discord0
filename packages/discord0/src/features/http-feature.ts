import { createInteractionHandler } from "../http/create-interaction-handler";
import type { HttpFeatureOptions } from "./contracts/http";
import { interactionsContract } from "./contracts/interactions";
import { defineFeature } from "./define-feature";

export function httpFeature(options: HttpFeatureOptions = {}) {
  return defineFeature({
    name: "http",
    requires: [interactionsContract],
    conflicts: ["gateway"],
    create: ({ router }) => {
      let handler: ((request: Request) => Promise<Response>) | undefined;
      return {
        fetch(request: Request): Promise<Response> {
          if (!handler) {
            const publicKey =
              options.publicKey ??
              globalThis.process?.env.PUBLIC_KEY ??
              globalThis.process?.env.DISCORD_PUBLIC_KEY;
            if (!publicKey)
              throw new Error(
                "Pass publicKey to httpFeature or set PUBLIC_KEY before serving interactions",
              );
            handler = createInteractionHandler(router, {
              ...options,
              publicKey,
            });
          }
          return handler(request);
        },
      };
    },
  });
}
export type { HttpFeatureAPI, HttpFeatureOptions } from "./contracts/http";
