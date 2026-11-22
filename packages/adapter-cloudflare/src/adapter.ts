import type { HostedAdapter } from "discord0";

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/**
 * Set as `adapter` in discord0.config.ts. `discord0 deploy` bundles the app
 * with this package's `cloudflare(app)` and uploads it.
 */
export default function adapter(): HostedAdapter {
  return {
    name: "cloudflare",
    runtime: {
      module: import.meta.resolve("./index.ts"),
      export: "cloudflare",
    },
    platform: "browser",
    output: "worker.mjs",
    files: ({ name }) => ({
      "package.json": json({ name, private: true, type: "module" }),
      "wrangler.json": json({
        name,
        main: "worker.mjs",
        compatibility_date: "2026-11-03",
        // Exposes bindings through process.env for the default credential lookup.
        compatibility_flags: ["nodejs_compat"],
        workers_dev: true,
      }),
    }),
    // Workers always deploy live; there is no preview flag to add.
    command: () => ["wrangler", "deploy"],
    urlPatterns: [String.raw`https://[a-z0-9.-]+\.workers\.dev\b/?`],
    urlHint:
      "the *.workers.dev URL from Wrangler output or the Cloudflare dashboard",
  };
}
