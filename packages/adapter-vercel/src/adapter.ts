import type { HostedAdapter } from "discord0";

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const https = String.raw`(https://[^\s<>"'\x00-\x1f]+)`;

/**
 * Set as `adapter` in discord0.config.ts. `discord0 deploy` bundles the app
 * with this package's `vercel(app)` and uploads it.
 */
export default function adapter(): HostedAdapter {
  return {
    name: "vercel",
    runtime: {
      module: import.meta.resolve("./index.ts"),
      export: "vercel",
    },
    platform: "node",
    output: "api/interactions.mjs",
    // Vercel installs this itself and provides its request context.
    external: ["@vercel/functions"],
    files: ({ name }) => ({
      "package.json": json({
        name,
        private: true,
        type: "module",
        engines: { node: "22.x" },
        dependencies: { "@vercel/functions": "^3.0.0" },
      }),
      "vercel.json": json({
        framework: null,
        rewrites: [
          { source: "/interactions", destination: "/api/interactions" },
        ],
      }),
    }),
    command: ({ prod }) => ["vercel", "deploy", ...(prod ? ["--prod"] : [])],
    urlPatterns: [
      String.raw`"productionUrl"\s*:\s*"${https}`,
      String.raw`"url"\s*:\s*"${https}`,
      String.raw`Aliased:\s*${https}`,
      String.raw`Production:\s*${https}`,
      String.raw`Preview:\s*${https}`,
      String.raw`^\s*${https}\s*$`,
    ],
    urlHint: "the Production domain in the Vercel project dashboard",
  };
}
