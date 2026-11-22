import { readBody } from "../http/read-body";
import type { AppExecutionContext } from "../http/types";
import type { DiscordREST } from "../rest/types";
import { WebhookContext, WebhookRequest } from "./context";
import type {
  WebhookConfig,
  WebhookData,
  WebhookHandler,
  WebhookVerifier,
} from "./types";

export interface WebhookEntry extends WebhookData {
  verify: WebhookVerifier | false;
  maxBodyBytes: number | undefined;
  handler: WebhookHandler;
}

/** Static paths only, so every host can route them: `/webhooks/github`. */
const pathPattern = /^(?:\/[A-Za-z0-9._~-]+)+$/;
const methodPattern = /^[A-Z]+$/;

/** Checks a `webhook()` registration and returns its entry. */
export function webhookEntry(
  config: WebhookConfig,
  handler: WebhookHandler,
): WebhookEntry {
  const { path } = config;
  const label = `webhook(${JSON.stringify(path)})`;
  if (
    typeof path !== "string" ||
    !pathPattern.test(path) ||
    path.split("/").some((segment) => segment === "." || segment === "..")
  )
    throw new TypeError(
      `Invalid webhook path ${JSON.stringify(path)}: use an absolute path of letters, digits, and . _ ~ -, such as "/webhooks/github", with no trailing slash or query`,
    );
  if (config.verify !== false && typeof config.verify !== "function")
    throw new TypeError(
      `${label} needs verify: a function that checks each request, or false to accept unverified requests`,
    );
  if (typeof handler !== "function")
    throw new TypeError(`${label} needs a handler`);
  const methods = [
    ...new Set(
      (config.methods ?? ["POST"]).map((method) =>
        String(method).toUpperCase(),
      ),
    ),
  ];
  if (!methods.length || !methods.every((method) => methodPattern.test(method)))
    throw new TypeError(`${label} needs HTTP methods such as ["POST"]`);
  const limit = config.maxBodyBytes;
  if (limit !== undefined && (!Number.isFinite(limit) || limit < 1))
    throw new RangeError(`${label}: maxBodyBytes must be a positive number`);
  return { path, methods, verify: config.verify, maxBodyBytes: limit, handler };
}

/** Reads, verifies, and handles one request to a webhook route. */
export async function handleWebhook(
  entry: WebhookEntry,
  request: Request,
  options: {
    execution: AppExecutionContext | undefined;
    maxBodyBytes: number;
    rest: () => DiscordREST;
  },
): Promise<Response> {
  if (!entry.methods.includes(request.method))
    return new Response("Method Not Allowed", {
      status: 405,
      headers: { Allow: entry.methods.join(", ") },
    });
  const body = await readBody(
    request,
    entry.maxBodyBytes ?? options.maxBodyBytes,
  );
  if (!body) return new Response("Request body too large", { status: 413 });
  if (entry.verify) {
    let verdict: boolean | Response;
    try {
      verdict = await entry.verify(new WebhookRequest(request, body));
    } catch (error) {
      console.error(`Webhook ${entry.path} verification failed:`, error);
      verdict = false;
    }
    if (verdict instanceof Response) return verdict;
    if (verdict !== true) return new Response("Unauthorized", { status: 401 });
  }
  const waitUntil = (promise: Promise<unknown>) => {
    // Caught here, so a failed post never becomes an unhandled rejection.
    const tracked = Promise.resolve(promise).then(
      () => {},
      (error: unknown) =>
        console.error(`Webhook ${entry.path} background work failed:`, error),
    );
    options.execution?.waitUntil(tracked);
  };
  try {
    const response = await entry.handler(
      new WebhookContext(request, body, options.rest, waitUntil),
    );
    return response instanceof Response
      ? response
      : new Response(null, { status: 204 });
  } catch (error) {
    console.error(`Webhook ${entry.path} failed:`, error);
    return new Response("Webhook failed", { status: 500 });
  }
}
