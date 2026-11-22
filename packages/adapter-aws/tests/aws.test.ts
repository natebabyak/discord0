import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  buildDeployment,
  deploymentEndpoint,
  type FetchApplication,
} from "discord0";

import {
  aws,
  type FunctionUrlEvent,
  type LambdaStreaming,
  type ResponseMetadata,
  toAwsCron,
  toRequest,
} from "../src";
import adapter from "../src/adapter";

const target = adapter();

type Handler = (
  event: FunctionUrlEvent,
  stream: Writable,
  context: unknown,
) => Promise<void>;

/** Stands in for the runtime's `awslambda` global and records what was sent. */
function fakeLambda() {
  const sent: { metadata?: ResponseMetadata; body: string; ended: boolean } = {
    body: "",
    ended: false,
  };
  const stream = new Writable({
    write(chunk, _encoding, done) {
      sent.body += chunk.toString();
      done();
    },
    final(done) {
      sent.ended = true;
      done();
    },
  });
  const lambda: LambdaStreaming = {
    streamifyResponse: (handler) => handler,
    HttpResponseStream: {
      from(responseStream, metadata) {
        sent.metadata = metadata;
        return responseStream;
      },
    },
  };
  return { lambda, stream, sent };
}

const event = (
  overrides: Partial<FunctionUrlEvent> = {},
): FunctionUrlEvent => ({
  rawPath: "/interactions",
  rawQueryString: "a=1",
  headers: { "content-type": "application/json", "x-signature-ed25519": "ab" },
  cookies: ["one=1", "two=2"],
  body: Buffer.from('{"type":1}').toString("base64"),
  isBase64Encoded: true,
  requestContext: {
    domainName: "abc.lambda-url.us-east-1.on.aws",
    http: { method: "POST" },
  },
  ...overrides,
});

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true });
  delete globalThis.awslambda;
});

test("rebuilds the Function URL request", async () => {
  const request = toRequest(event());
  expect(request.url).toBe(
    "https://abc.lambda-url.us-east-1.on.aws/interactions?a=1",
  );
  expect(request.method).toBe("POST");
  expect(request.headers.get("x-signature-ed25519")).toBe("ab");
  expect(request.headers.get("cookie")).toBe("one=1; two=2");
  expect(await request.text()).toBe('{"type":1}');
  const get = toRequest(
    event({
      rawQueryString: "",
      body: "ignored",
      isBase64Encoded: false,
      requestContext: { domainName: "x.on.aws", http: { method: "GET" } },
    }),
  );
  expect(get.url).toBe("https://x.on.aws/interactions");
  expect(get.body).toBeNull();
});

test("streams the response before waitUntil work settles", async () => {
  const { lambda, stream, sent } = fakeLambda();
  const { promise: work, resolve: finish } = Promise.withResolvers<void>();
  const app: FetchApplication = {
    fetch(request, execution) {
      execution!.waitUntil(work);
      const headers = new Headers({ "content-type": "application/json" });
      headers.append("set-cookie", "a=1");
      return new Response(`{"url":"${request.url}"}`, {
        status: 202,
        headers,
      });
    },
  };
  const handler = aws(app, lambda) as Handler;
  let returned = false;
  const invocation = handler(event(), stream, {}).then(() => {
    returned = true;
  });
  while (!sent.ended) await Bun.sleep(1);
  expect(sent.metadata).toEqual({
    statusCode: 202,
    headers: { "content-type": "application/json" },
    cookies: ["a=1"],
  });
  expect(JSON.parse(sent.body).url).toEndWith("/interactions?a=1");
  await Bun.sleep(5);
  expect(returned).toBe(false);
  finish();
  await invocation;
  expect(returned).toBe(true);
});

test("ends empty responses and requires the Lambda runtime", async () => {
  const { lambda, stream, sent } = fakeLambda();
  const handler = aws(
    { fetch: () => new Response(null, { status: 404 }) },
    lambda,
  ) as Handler;
  await handler(event(), stream, {});
  expect(sent).toMatchObject({ body: "", ended: true });
  expect(sent.metadata?.statusCode).toBe(404);
  expect(() => aws({ fetch: () => new Response() }, undefined)).toThrow(
    "globalThis.awslambda",
  );
});

test("builds a streaming Lambda with a Function URL", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "discord0-aws-"));
  roots.push(cwd);
  await mkdir(join(cwd, "src"));
  await writeFile(join(cwd, "package.json"), '{"name":"my-bot"}');
  await writeFile(
    join(cwd, "src", "index.ts"),
    "export default { fetch: (r, e) => { e.waitUntil(Promise.resolve()); return new Response('fn'); } };",
  );
  expect(fileURLToPath(target.runtime.module)).toBe(
    fileURLToPath(new URL("../src/index.ts", import.meta.url)),
  );
  const built = await buildDeployment(target, "src/index.ts", cwd);
  const config = await Bun.file(
    join(built.directory, "serverless.json"),
  ).json();
  expect(config).toMatchObject({
    service: "my-bot",
    frameworkVersion: "3",
    provider: {
      runtime: "nodejs22.x",
      environment: {
        DISCORD_PUBLIC_KEY: "${ssm:/my-bot/DISCORD_PUBLIC_KEY}",
      },
    },
    functions: {
      interactions: {
        handler: "index.handler",
        url: { invokeMode: "RESPONSE_STREAM" },
      },
    },
  });
  const { lambda, stream, sent } = fakeLambda();
  globalThis.awslambda = lambda;
  const fn = await import(
    pathToFileURL(join(built.directory, "index.mjs")).href
  );
  expect(fn.handler).toBe(fn.default);
  await fn.handler(event(), stream, {});
  expect(sent.body).toBe("fn");
  expect(target.command({ prod: true })).toEqual([
    "serverless@3",
    "deploy",
    "--stage",
    "prod",
  ]);
  expect(target.command({ prod: false })).toContain("dev");
});

test("finds the function URL in Serverless output", () => {
  const output = `
✔ Service deployed to stack my-bot-prod (52s)

endpoint: https://abcdefghijklmnop1234567890.lambda-url.eu-west-2.on.aws/
functions:
  interactions: my-bot-prod-interactions (6.1 kB)
`;
  expect(deploymentEndpoint(target, output)).toBe(
    "https://abcdefghijklmnop1234567890.lambda-url.eu-west-2.on.aws/interactions",
  );
  expect(
    deploymentEndpoint(target, "See https://docs.aws.amazon.com/lambda/"),
  ).toBeUndefined();
});

test("converts five-field cron to EventBridge's six fields", () => {
  expect(toAwsCron("0 13 * * *")).toBe("0 13 * * ? *");
  expect(toAwsCron("*/15 9-17 * * 1-5")).toBe("*/15 9-17 ? * 2-6 *");
  expect(toAwsCron("0 0 * * 0,6")).toBe("0 0 ? * 1,7 *");
  // A step counts days; only the start shifts.
  expect(toAwsCron("0 0 * * */2")).toBe("0 0 ? * */2 *");
  expect(toAwsCron("0 0 * * 1-5/2")).toBe("0 0 ? * 2-6/2 *");
  expect(toAwsCron("30 6 1,15 */3 *")).toBe("30 6 1,15 */3 ? *");
  expect(() => toAwsCron("0 0 1 * 1")).toThrow("cannot combine");
});

test("schedules each task with EventBridge Scheduler in its time zone", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "discord0-aws-"));
  roots.push(cwd);
  await mkdir(join(cwd, "src"));
  await writeFile(join(cwd, "package.json"), '{"name":"my-bot"}');
  const discord0 = fileURLToPath(import.meta.resolve("discord0"));
  await writeFile(
    join(cwd, "src", "index.ts"),
    `import { Discord } from ${JSON.stringify(discord0)};
    const app = new Discord();
    const record = (c) => { (globalThis.ran ??= []).push([c.task.name, c.scheduledTime.toISOString()]); };
    app.task({ name: "standup", expression: "0 9 * * 1-5", timezone: "America/Toronto" }, record);
    app.task("cleanup", "0 3 * * *", record);
    export default app;`,
  );
  const built = await buildDeployment(target, "src/index.ts", cwd);
  const config = await Bun.file(
    join(built.directory, "serverless.json"),
  ).json();
  expect(config.functions.tasks).toEqual({
    handler: "index.task",
    timeout: 300,
    events: [
      {
        schedule: {
          method: "scheduler",
          rate: ["cron(0 9 ? * 2-6 *)"],
          timezone: "America/Toronto",
          input: {
            task: "standup",
            scheduledTime: "<aws.scheduler.scheduled-time>",
          },
        },
      },
      {
        schedule: {
          method: "scheduler",
          rate: ["cron(0 3 * * ? *)"],
          timezone: "UTC",
          input: {
            task: "cleanup",
            scheduledTime: "<aws.scheduler.scheduled-time>",
          },
        },
      },
    ],
  });
  globalThis.awslambda = fakeLambda().lambda;
  const fn = await import(
    pathToFileURL(join(built.directory, "index.mjs")).href
  );
  const ran: unknown[] = [];
  (globalThis as { ran?: unknown[] }).ran = ran;
  await fn.task({ task: "standup", scheduledTime: "2026-11-23T14:00:00Z" });
  await expect(fn.task({ task: "missing" })).rejects.toThrow(
    "Unknown task: missing",
  );
  expect(ran).toEqual([["standup", "2026-11-23T14:00:00.000Z"]]);

  // Without tasks there is no tasks function.
  await writeFile(
    join(cwd, "src", "index.ts"),
    "export default { fetch: () => new Response() };",
  );
  await buildDeployment(target, "src/index.ts", cwd);
  expect(
    (await Bun.file(join(built.directory, "serverless.json")).json()).functions,
  ).not.toHaveProperty("tasks");
});

test("rejects schedules EventBridge cannot express", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "discord0-aws-"));
  roots.push(cwd);
  await mkdir(join(cwd, "src"));
  await writeFile(join(cwd, "package.json"), '{"name":"my-bot"}');
  const discord0 = fileURLToPath(import.meta.resolve("discord0"));
  await writeFile(
    join(cwd, "src", "index.ts"),
    `import { Discord } from ${JSON.stringify(discord0)};
    export default new Discord().task("both", "0 0 1 * 1", () => {});`,
  );
  await expect(buildDeployment(target, "src/index.ts", cwd)).rejects.toThrow(
    "split it into two tasks",
  );
});
