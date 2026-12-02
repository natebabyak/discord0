import { readBody } from "../http/read-body";
import type { AppExecutionContext } from "../http/types";
import type { createSignatureVerifier } from "../http/verify-signature";
import { type EventPayload, parseEvent } from "./parse-event";

/**
 * Reads, verifies, and acknowledges one webhook event request. PINGs and
 * events both answer `204` at once; `run` handles the event in the background.
 */
export async function handleEventRequest(
  request: Request,
  options: {
    verifier: () => ReturnType<typeof createSignatureVerifier>;
    maxBodyBytes: number;
    execution: AppExecutionContext | undefined;
    run: (payload: Extract<EventPayload, { type: 1 }>) => Promise<void>;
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
  let payload: EventPayload | undefined;
  try {
    payload = parseEvent(
      JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body)),
    );
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  if (!payload) return new Response("Invalid event", { status: 400 });
  if (payload.type === 1) {
    const completion = options.run(payload);
    options.execution?.waitUntil(completion);
  }
  return new Response(null, { status: 204 });
}
