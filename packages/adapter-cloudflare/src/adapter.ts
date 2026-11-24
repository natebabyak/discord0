import type { HostedAdapter } from "discord0";

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/**
 * Cloudflare Workers deployment adapter for `discord0.config.ts`.
 * `discord0 deploy` bundles the app with `cloudflare(app)` and deploys it with
 * Wrangler.
 *
 * @example
 * ```ts
 * import adapter from "@discord0/adapter-cloudflare";
 * import { defineConfig } from "discord0";
 *
 * export default defineConfig({ adapter: adapter() });
 * ```
 *
 * @see [Cloudflare Workers adapter](https://discord0.babyak.dev/adapters/cloudflare/)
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
    files: ({ name, tasks }) => ({
      "package.json": json({ name, private: true, type: "module" }),
      "wrangler.json": json({
        name,
        main: "worker.mjs",
        compatibility_date: "2026-11-03",
        // Exposes bindings through process.env for the default credential lookup.
        compatibility_flags: ["nodejs_compat"],
        workers_dev: true,
        // Always written, so removing every task also removes its triggers.
        triggers: {
          crons: [...new Set(tasks.map((task) => task.expression))],
        },
      }),
    }),
    // Cron Triggers fire in UTC; scheduled() runs every task on the trigger.
    tasks: {
      timezones: false,
      notes: (tasks) => {
        const crons = new Set(tasks.map((task) => task.expression)).size;
        return [
          `${crons === 1 ? "1 Cron Trigger" : `${crons} Cron Triggers`}. Workers Free allows 5 per account and 10 ms of CPU per run; Workers Paid allows 1,000. Trigger changes can take up to 15 minutes to apply.`,
        ];
      },
    },
    // Workers always deploy live; there is no preview flag to add.
    command: () => ["wrangler", "deploy"],
    urlPatterns: [String.raw`https://[a-z0-9.-]+\.workers\.dev\b/?`],
    urlHint:
      "the *.workers.dev URL from Wrangler output or the Cloudflare dashboard",
  };
}
