import type { HostedAdapter } from "discord0";

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/**
 * Set as `adapter` in discord0.config.ts. `discord0 deploy` bundles the app
 * with this package's `aws(app)` and uploads it.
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
    // Lambda calls a named export: `index.handler`.
    entry: "export { handler };",
    files: ({ name }) => ({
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
        package: { patterns: ["!**", "index.mjs"] },
        functions: {
          interactions: {
            handler: "index.handler",
            // Streaming sends the response before waitUntil work finishes.
            url: { invokeMode: "RESPONSE_STREAM" },
          },
        },
      }),
    }),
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
      "the function URL from `bun x serverless@3 info` or the Lambda console",
  };
}
