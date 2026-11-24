import type { HostedAdapter } from "discord0";

import { toAwsCron } from "./cron";

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/**
 * AWS Lambda deployment adapter for `discord0.config.ts`.
 * `discord0 deploy` bundles the app with `aws(app)` behind a Lambda Function
 * URL (`RESPONSE_STREAM`) and uploads it with Serverless Framework v3.
 *
 * @example
 * ```ts
 * import adapter from "@discord0/adapter-aws";
 * import { defineConfig } from "discord0";
 *
 * export default defineConfig({ adapter: adapter() });
 * ```
 *
 * @see [AWS Lambda adapter](https://discord0.babyak.dev/adapters/aws/)
 */
export default function adapter(): HostedAdapter {
  return {
    name: "aws",
    runtime: {
      module: import.meta.resolve("./index.ts"),
      export: "aws",
    },
    platform: "node",
    output: "index.mjs",
    // Lambda calls named exports: `index.handler`, and `index.task` for schedules.
    entry: "export { handler };\nexport const task = runtime.awsTask(app);",
    files: ({ name, tasks }) => ({
      "package.json": json({ name, private: true, type: "module" }),
      "serverless.json": json({
        service: name,
        frameworkVersion: "3",
        provider: {
          name: "aws",
          runtime: "nodejs22.x",
          architecture: "arm64",
          memorySize: 256,
          // Covers deferred work after the initial response, which keeps the invocation alive.
          timeout: 60,
          environment: {
            DISCORD_PUBLIC_KEY: `\${ssm:/${name}/DISCORD_PUBLIC_KEY}`,
            DISCORD_BOT_TOKEN: `\${ssm:/${name}/DISCORD_BOT_TOKEN}`,
          },
        },
        // Bundle only; linked `index.mjs.map` stays local for stack traces.
        package: { patterns: ["!**", "index.mjs"] },
        functions: {
          interactions: {
            handler: "index.handler",
            // Streaming sends the response before waitUntil work finishes.
            url: { invokeMode: "RESPONSE_STREAM" },
          },
          ...(tasks.length
            ? {
                tasks: {
                  handler: "index.task",
                  // Scheduled work may outlast the interactions timeout.
                  timeout: 300,
                  // EventBridge Scheduler honors IANA time zones and daylight saving time.
                  events: tasks.map((task) => ({
                    schedule: {
                      method: "scheduler",
                      rate: [`cron(${toAwsCron(task.expression)})`],
                      timezone: task.timezone,
                      input: {
                        task: task.name,
                        scheduledTime: "<aws.scheduler.scheduled-time>",
                      },
                    },
                  })),
                },
              }
            : {}),
        },
      }),
    }),
    tasks: {
      timezones: true,
      notes: () => [
        "EventBridge Scheduler invokes the tasks function, which stops after 300 seconds; Scheduler is billed per invocation.",
      ],
    },
    // Serverless Framework v3 deploys without a vendor account; v4 requires one.
    command: ({ prod }) => [
      "serverless@3",
      "deploy",
      "--stage",
      prod ? "prod" : "dev",
    ],
    urlPatterns: [
      String.raw`https://[a-z0-9]+\.lambda-url\.[a-z0-9-]+\.on\.aws\b/?`,
    ],
    urlHint:
      "the function URL from `npx serverless@3 info` or the Lambda console",
  };
}
