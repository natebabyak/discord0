import type { HostedAdapter } from "discord0";

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const https = String.raw`(https://[^\s<>"'\x00-\x1f]+)`;

/**
 * Set as `adapter` in discord0.config.ts. `discord0 deploy` bundles the app
 * with this package's `netlify(app)` and uploads it.
 */
export default function adapter(): HostedAdapter {
  return {
    name: "netlify",
    runtime: {
      module: import.meta.resolve("./index.ts"),
      export: "netlify",
    },
    platform: "node",
    output: "functions/interactions.mjs",
    entry: [
      'export const config = { path: "/interactions" };',
      // Each generated scheduled function imports this to run its task.
      "export const task = (name) => runtime.netlifyTask(app, name);",
    ].join("\n"),
    files: ({ name, tasks }) => ({
      "package.json": json({
        name,
        private: true,
        type: "module",
        engines: { node: "22.x" },
      }),
      "public/index.html": "Discord0 interactions endpoint: /interactions\n",
      "netlify.toml":
        '[build]\n  publish = "public"\n[functions]\n  directory = "functions"\n  node_bundler = "esbuild"\n',
      // One scheduled function per task; Netlify reads config.schedule from each file.
      ...Object.fromEntries(
        tasks.map((task) => [
          `functions/task-${task.name}.mjs`,
          [
            'import { task } from "./interactions.mjs";',
            `export default task(${JSON.stringify(task.name)});`,
            `export const config = { schedule: ${JSON.stringify(task.expression)} };`,
            "",
          ].join("\n"),
        ]),
      ),
    }),
    // Scheduled functions run in UTC, on published deploys only.
    tasks: {
      timezones: false,
      notes: () => [
        "Netlify scheduled functions run on published deploys only (--prod) and stop after 30 seconds.",
      ],
    },
    command: ({ prod }) => [
      "netlify-cli",
      "deploy",
      ...(prod ? ["--prod"] : []),
    ],
    urlPatterns: [
      String.raw`"url"\s*:\s*"${https}`,
      String.raw`"deploy_url"\s*:\s*"${https}`,
      String.raw`(?:Deployed to production URL|Production URL):\s*<?${https}`,
      String.raw`(?:Website draft URL|Draft URL):\s*<?${https}`,
      String.raw`Deployed draft to\s+${https}`,
      String.raw`Website URL:\s*<?${https}`,
      String.raw`Unique deploy URL:\s*<?${https}`,
    ],
    urlHint: "the site URL from `netlify-cli status` or the Netlify dashboard",
  };
}
