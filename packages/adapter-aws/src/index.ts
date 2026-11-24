import { Readable, type Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";

import {
  applyHostDefaults,
  Discord0Error,
  type FetchApplication,
  type TaskApplication,
} from "discord0";

/**
 * Default `autoDeferAfterMs` (1000ms) applied on AWS Lambda when left unset on
 * `new Discord()`, leaving room for cold starts inside Discord's 3s window.
 *
 * @see [AWS Lambda deferred work](https://discord0.babyak.dev/adapters/aws/#deferred-work)
 */
export const defaultAutoDeferAfterMs = 1000;

/**
 * Lambda Function URL event (payload format 2.0) fields read by {@link toRequest}
 * and {@link aws}.
 *
 * @see [AWS Lambda adapter](https://discord0.babyak.dev/adapters/aws/)
 */
export interface FunctionUrlEvent {
  rawPath: string;
  rawQueryString?: string;
  headers?: Record<string, string | undefined>;
  cookies?: string[];
  body?: string;
  isBase64Encoded?: boolean;
  requestContext: { domainName: string; http: { method: string } };
}

/**
 * HTTP status, headers, and cookies passed to
 * `awslambda.HttpResponseStream.from()`.
 *
 * @see [AWS Lambda adapter](https://discord0.babyak.dev/adapters/aws/)
 */
export interface ResponseMetadata {
  statusCode: number;
  headers: Record<string, string>;
  cookies: string[];
}

type StreamingHandler = (
  event: FunctionUrlEvent,
  responseStream: Writable,
  context: unknown,
) => Promise<void>;

/**
 * Response streaming API installed on `globalThis.awslambda` by the Node.js
 * Lambda runtime. Pass a fake to `aws(app, lambda)` in tests.
 *
 * @see [AWS Lambda deferred work](https://discord0.babyak.dev/adapters/aws/#deferred-work)
 */
export interface LambdaStreaming {
  streamifyResponse(handler: StreamingHandler): unknown;
  HttpResponseStream: {
    from(stream: Writable, metadata: ResponseMetadata): Writable;
  };
}

declare global {
  var awslambda: LambdaStreaming | undefined;
}

/**
 * Converts a Lambda Function URL v2.0 event into a standard Fetch `Request`.
 *
 * @see [AWS Lambda adapter](https://discord0.babyak.dev/adapters/aws/)
 */
export function toRequest(event: FunctionUrlEvent): Request {
  const { domainName, http } = event.requestContext;
  const query = event.rawQueryString ? `?${event.rawQueryString}` : "";
  const headers = new Headers();
  for (const [name, value] of Object.entries(event.headers ?? {}))
    if (value !== undefined) headers.set(name, value);
  if (event.cookies?.length) headers.set("cookie", event.cookies.join("; "));
  const method = http.method.toUpperCase();
  const body =
    event.body === undefined || method === "GET" || method === "HEAD"
      ? undefined
      : Buffer.from(event.body, event.isBase64Encoded ? "base64" : "utf8");
  return new Request(`https://${domainName}${event.rawPath}${query}`, {
    method,
    headers,
    body,
  });
}

function metadata(response: Response): ResponseMetadata {
  const headers: Record<string, string> = {};
  response.headers.forEach((value, name) => {
    if (name !== "set-cookie") headers[name] = value;
  });
  return {
    statusCode: response.status,
    headers,
    cookies: response.headers.getSetCookie(),
  };
}

/**
 * Wraps a `Discord` app into a streaming AWS Lambda Function URL handler
 * (`InvokeMode: RESPONSE_STREAM`). Streams the response immediately to Discord
 * and keeps the invocation alive until all `waitUntil` work settles.
 *
 * @example
 * ```ts
 * import { aws } from "@discord0/adapter-aws";
 * import app from "./index";
 *
 * export const handler = aws(app);
 * ```
 *
 * @see [AWS Lambda adapter](https://discord0.babyak.dev/adapters/aws/)
 */
export function aws(app: FetchApplication, lambda = globalThis.awslambda) {
  if (!lambda)
    throw new Discord0Error(
      "UNSUPPORTED_RUNTIME",
      "aws() needs the Lambda Node.js runtime's response streaming (globalThis.awslambda)",
      {
        fix: "Run the bundle discord0 deploy aws builds on Lambda's Node.js runtime behind a Function URL with InvokeMode RESPONSE_STREAM. In tests, pass a fake as aws(app, lambda).",
      },
    );
  applyHostDefaults(app, { autoDeferAfterMs: defaultAutoDeferAfterMs });
  return lambda.streamifyResponse(async (event, responseStream) => {
    const lifetimes: Promise<void>[] = [];
    try {
      const response = await app.fetch(toRequest(event), {
        waitUntil: (promise) => {
          lifetimes.push(promise);
        },
      });
      const stream = lambda.HttpResponseStream.from(
        responseStream,
        metadata(response),
      );
      if (response.body)
        await pipeline(
          Readable.fromWeb(response.body as NodeReadableStream),
          stream,
        );
      else stream.end();
    } finally {
      // waitUntil may be called while earlier work settles.
      for (let settled = 0; settled < lifetimes.length;) {
        const batch = lifetimes.slice(settled);
        settled = lifetimes.length;
        const results = await Promise.allSettled(batch);
        for (const result of results)
          if (result.status === "rejected") console.error(result.reason);
      }
    }
  });
}

/**
 * Event payload EventBridge Scheduler sends to the {@link awsTask} Lambda
 * handler.
 *
 * @see [AWS Lambda scheduled tasks](https://discord0.babyak.dev/adapters/aws/#scheduled-tasks)
 */
export interface TaskEvent {
  task: string;
  /** Scheduler's `<aws.scheduler.scheduled-time>`, an ISO 8601 time. */
  scheduledTime?: string;
}

/**
 * Wraps a `Discord` app into a Lambda handler invoked by AWS EventBridge
 * Scheduler to run a named `app.task()`.
 *
 * @example
 * ```ts
 * import { awsTask } from "@discord0/adapter-aws";
 * import app from "./index";
 *
 * export const task = awsTask(app);
 * ```
 *
 * @see [AWS Lambda scheduled tasks](https://discord0.babyak.dev/adapters/aws/#scheduled-tasks)
 */
export function awsTask(app: FetchApplication) {
  return async (event: TaskEvent) => {
    const tasks = app as FetchApplication & Partial<TaskApplication>;
    if (typeof tasks.runTask !== "function")
      throw new Discord0Error(
        "NO_SCHEDULED_TASK",
        `EventBridge Scheduler asked for task ${JSON.stringify(event.task)}, but the app has no scheduled tasks to run`,
      );
    const time = event.scheduledTime
      ? new Date(event.scheduledTime)
      : undefined;
    await tasks.runTask(event.task, {
      scheduledTime: time && !Number.isNaN(time.getTime()) ? time : undefined,
    });
  };
}

export { toAwsCron } from "./cron";
export { default } from "./adapter";
