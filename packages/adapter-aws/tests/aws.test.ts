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
