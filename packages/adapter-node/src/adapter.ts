import type { SelfHostedAdapter } from "discord0";

/**
 * Set as `adapter` in discord0.config.ts. `discord0 deploy` bundles the app
 * into a server that starts with this package's `serve(app)`; run it yourself.
 */
export default function adapter(): SelfHostedAdapter {
  return {
    name: "node",
    runtime: {
      module: import.meta.resolve("./index.ts"),
      export: "serve",
    },
    platform: "node",
    output: "index.mjs",
    start: ["node", "index.mjs"],
  };
}
