import type { APIInteraction } from "discord-api-types/v10";

import { Discord0Error } from "../errors";
import type { InteractionDispatch } from "../interactions/router-types";
import { parseInteraction } from "./parse-interaction";
import { readBody } from "./read-body";
import type { AppExecutionContext, InteractionHandlerOptions } from "./types";
import { createSignatureVerifier } from "./verify-signature";

/** Fetch-compatible, signed interactions endpoint for serverless hosts. */
export function createInteractionHandler(
  router: { dispatch(interaction: APIInteraction): InteractionDispatch },
  options: InteractionHandlerOptions,
): (request: Request, execution?: AppExecutionContext) => Promise<Response> {
  const limit = options.maxBodyBytes ?? 1_048_576;
  const age = options.maxTimestampAge ?? 300;
  if (!Number.isFinite(limit) || limit < 1 || !Number.isFinite(age) || age <= 0)
    throw new Discord0Error(
      "INVALID_REST_OPTION",
      `Invalid interaction request limits: maxBodyBytes is ${limit} and maxTimestampAge is ${age}; both must be positive`,
    );
  const verifier = createSignatureVerifier(options.publicKey, age);

  return async (request, execution) => {
    if (new URL(request.url).pathname !== (options.path ?? "/interactions"))
      return new Response("Not Found", { status: 404 });
    if (request.method !== "POST")
      return new Response("Method Not Allowed", {
        status: 405,
        headers: { Allow: "POST" },
      });
    if (!verifier.validHeaders(request.headers))
      return new Response("Invalid signature", { status: 401 });
    const body = await readBody(request, limit);
    if (!body) return new Response("Request body too large", { status: 413 });
    if (!(await verifier.verify(request.headers, body)))
      return new Response("Invalid signature", { status: 401 });
    let payload: unknown;
    try {
      payload = JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(body),
      );
    } catch {
      return new Response("Bad JSON", { status: 400 });
    }
    const interaction = parseInteraction(payload);
    if (!interaction)
      return new Response("Invalid interaction", { status: 400 });
    const dispatch = router.dispatch(interaction);
    if (execution) execution.waitUntil(dispatch.completion);
    else options.waitUntil?.(dispatch.completion);
    try {
      return Response.json(await dispatch.response);
    } catch {
      return new Response("Interaction failed", { status: 500 });
    }
  };
}
