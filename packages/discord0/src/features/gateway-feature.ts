import { Gateway } from "../gateway/gateway";
import type { GatewayOptions } from "../gateway/types";
import { interactionsContract } from "./contracts/interactions";
import { restContract } from "./contracts/rest";
import { defineFeature } from "./define-feature";

export interface GatewayFeatureOptions extends GatewayOptions {
  token?: string;
}
export interface GatewayFeatureAPI {
  startGateway(): Promise<void>;
}

export function gatewayFeature(options: GatewayFeatureOptions = {}) {
  return defineFeature({
    name: "gateway",
    requires: [restContract, interactionsContract],
    conflicts: ["http"],
    create: ({ rest, router, onShutdown }) => {
      let gateway: Gateway | undefined;
      onShutdown(async () => {
        await gateway?.stop();
        gateway = undefined;
      });
      return {
        async startGateway(): Promise<void> {
          const token =
            options.token ??
            globalThis.process?.env.BOT_TOKEN ??
            globalThis.process?.env.DISCORD_TOKEN;
          if (!token)
            throw new Error(
              "Pass token to gatewayFeature or set BOT_TOKEN before connecting to the Gateway",
            );
          gateway ??= new Gateway(rest, router, token, options);
          const current = gateway;
          try {
            await current.connect();
          } catch (error) {
            await current.stop();
            if (gateway === current) gateway = undefined;
            throw error;
          }
        },
      } satisfies GatewayFeatureAPI;
    },
  });
}
