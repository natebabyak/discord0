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
    // serve() runs tasks with Bun.cron in the server process, in each task's time zone.
    tasks: {
      timezones: true,
      notes: () => [
        "Tasks run inside the server while it's up. Run more than one replica? Set DISCORD0_TASKS=off in all but one.",
      ],
    },
  };
}
