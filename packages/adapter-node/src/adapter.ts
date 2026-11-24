import type { SelfHostedAdapter } from "discord0";

/**
 * Self-hosted Node.js deployment adapter for `discord0.config.ts`.
 * `discord0 deploy` bundles the app into a standalone Node.js HTTP server
 * started with `serve(app)`.
 *
 * @example
 * ```ts
 * import adapter from "@discord0/adapter-node";
 * import { defineConfig } from "discord0";
 *
 * export default defineConfig({ adapter: adapter() });
 * ```
 *
 * @see [Node.js adapter](https://discord0.babyak.dev/adapters/node/)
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
    // serve() runs tasks in the server process, in each task's time zone.
    tasks: {
      timezones: true,
      notes: () => [
        "Tasks run inside the server while it's up. Run more than one replica? Set DISCORD0_TASKS=off in all but one.",
      ],
    },
  };
}
