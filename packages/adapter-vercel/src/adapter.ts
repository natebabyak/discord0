import { Discord0Error, type HostedAdapter, type WebhookData } from "discord0";

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
/** True when the expression fires at most once a day, as Vercel Hobby requires. */
const daily = (expression: string) => /^\d+ \d+ /.test(expression);
const https = String.raw`(https://[^\s<>"'\x00-\x1f]+)`;

/** Every path the interactions function serves; rewrites keep the original URL. */
function rewrites(interactionsPath: string, webhooks: readonly WebhookData[]) {
  const paths = [interactionsPath, ...webhooks.map((webhook) => webhook.path)];
  for (const path of paths)
    if (path === "/api" || path.startsWith("/api/"))
      throw new Discord0Error(
        "PATH_CONFLICT",
        `App path ${path} is under /api, where Vercel serves the generated functions`,
        { fix: "Choose another path, such as /webhooks/<service>." },
      );
  return paths.map((source) => ({ source, destination: "/api/interactions" }));
}

/**
 * Vercel Functions deployment adapter for `discord0.config.ts`.
 * `discord0 deploy` bundles the app with `vercel(app)` and deploys it with the
 * Vercel CLI.
 *
 * @example
 * ```ts
 * import adapter from "@discord0/adapter-vercel";
 * import { defineConfig } from "discord0";
 *
 * export default defineConfig({ adapter: adapter() });
 * ```
 *
 * @see [Vercel Functions adapter](https://discord0.babyak.dev/adapters/vercel/)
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
    // Vercel bundles api/tasks.mjs with this module, which runs the task it names.
    entry: "export const tasks = runtime.vercelTasks(app);",
    files: ({ name, interactionsPath, tasks, webhooks }) => ({
      "package.json": json({
        name,
        private: true,
        type: "module",
        engines: { node: "22.x" },
        dependencies: { "@vercel/functions": "^3.0.0" },
      }),
      // Keep linked sourcemaps local; Vercel would otherwise upload the whole tree.
      ".vercelignore": "*.map\n.discord0-files.json\n",
      "vercel.json": json({
        framework: null,
        rewrites: rewrites(interactionsPath, webhooks),
        // Always written, so removing every task also removes its cron jobs.
        crons: tasks.map((task) => ({
          path: `/api/tasks?task=${encodeURIComponent(task.name)}`,
          schedule: task.expression,
        })),
      }),
      ...(tasks.length
        ? {
            "api/tasks.mjs":
              'export { tasks as default } from "./interactions.mjs";\n',
          }
        : {}),
    }),
    // Cron Jobs run in UTC, on production deployments only.
    tasks: {
      timezones: false,
      notes: (tasks) => {
        const frequent = tasks.filter((task) => !daily(task.expression));
        return [
          "Set CRON_SECRET in the Vercel project; the task route refuses requests without it. Cron Jobs run on production deployments only (--prod).",
          ...(frequent.length
            ? [
                `${frequent.map((task) => task.name).join(", ")} ${frequent.length === 1 ? "runs" : "run"} more than once a day, which Vercel Hobby rejects; Hobby also runs crons anywhere within the scheduled hour.`,
              ]
            : []),
        ];
      },
    },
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
