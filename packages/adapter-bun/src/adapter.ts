import type { SelfHostedAdapter } from "discord0";

/**
 * Self-hosted Bun deployment adapter for `discord0.config.ts`.
 * `discord0 deploy` bundles the app into a standalone Bun server started with
 * `serve(app)`.
 *
 * @example
 * ```ts
 * import adapter from "@discord0/adapter-bun";
 * import { defineConfig } from "discord0";
 *
 * export default defineConfig({ adapter: adapter() });
 * ```
 *
 * @see [Bun adapter](https://discord0.babyak.dev/adapters/bun/)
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
    // serve() runs tasks with Bun.cron in the server process, in each task's time zone.
    tasks: {
      timezones: true,
      notes: () => [
        "Tasks run inside the server while it's up. Run more than one replica? Set DISCORD0_TASKS=off in all but one.",
      ],
    },
  };
}
