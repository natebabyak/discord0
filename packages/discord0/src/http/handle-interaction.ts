import type { APIInteraction } from "discord-api-types/v10";

import type { InteractionDispatch } from "../interactions/router-types";
import { parseInteraction } from "./parse-interaction";
import { readBody } from "./read-body";
import type { AppExecutionContext } from "./types";
import type { createSignatureVerifier } from "./verify-signature";

export async function handleInteraction(
  request: Request,
  options: {
    verifier: () => ReturnType<typeof createSignatureVerifier>;
    maxBodyBytes: number;
    execution: AppExecutionContext | undefined;
    dispatch(interaction: APIInteraction): InteractionDispatch;
  },
): Promise<Response> {
  if (request.method !== "POST")
    return new Response("Method Not Allowed", {
      status: 405,
      headers: { Allow: "POST" },
    });
  const verifier = options.verifier();
  const signature = verifier.readHeaders(request.headers);
  if (!signature) return new Response("Invalid signature", { status: 401 });
  const body = await readBody(request, options.maxBodyBytes);
  if (!body) return new Response("Request body too large", { status: 413 });
  if (!(await verifier.verify(signature, body)))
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
  if (!interaction) return new Response("Invalid interaction", { status: 400 });
  const dispatch = options.dispatch(interaction);
  options.execution?.waitUntil(dispatch.completion);
  try {
    return Response.json(await dispatch.response);
  } catch {
    return new Response("Interaction failed", { status: 500 });
  }
}
