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
 * Cold starts often use ~0.7–1.5s before the handler runs (see deferred-work
 * guide). Defer sooner than the global 2000ms default so Discord's 3s window
 * still has room for the acknowledgement.
 */
export const defaultAutoDeferAfterMs = 1000;

/** The Lambda Function URL event (payload format 2.0) fields the adapter reads. */
export interface FunctionUrlEvent {
  rawPath: string;
  rawQueryString?: string;
  headers?: Record<string, string | undefined>;
  cookies?: string[];
  body?: string;
  isBase64Encoded?: boolean;
  requestContext: { domainName: string; http: { method: string } };
}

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

/** The response streaming API the Node.js Lambda runtime installs as a global. */
export interface LambdaStreaming {
  streamifyResponse(handler: StreamingHandler): unknown;
  HttpResponseStream: {
    from(stream: Writable, metadata: ResponseMetadata): Writable;
  };
}

declare global {
  var awslambda: LambdaStreaming | undefined;
}

/** Rebuild the Fetch request a Function URL received. */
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
 * A Lambda handler for a Function URL with `InvokeMode: RESPONSE_STREAM`.
 * The response reaches Discord as soon as the stream ends, and the invocation
 * stays alive until every `waitUntil` promise settles, so deferred replies finish.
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

/** The input EventBridge Scheduler sends the generated `tasks` function. */
export interface TaskEvent {
  task: string;
  /** Scheduler's `<aws.scheduler.scheduled-time>`, an ISO 8601 time. */
  scheduledTime?: string;
}

/**
 * A Lambda handler that runs the task an EventBridge Scheduler event names.
 * A failed task rejects, so Scheduler's retry policy applies.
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
