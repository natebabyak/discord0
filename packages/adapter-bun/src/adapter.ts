import type { SelfHostedAdapter } from "discord0";

/**
 * Set as `adapter` in discord0.config.ts. `discord0 deploy` bundles the app
 * into a server that starts with this package's `serve(app)`; run it yourself.
 */
export default function adapter(): SelfHostedAdapter {
  return {
    name: "bun",
    runtime: {
      module: import.meta.resolve("./index.ts"),
      export: "serve",
    },
    platform: "bun",
    output: "index.js",
    start: ["bun", "index.js"],
  };
}
