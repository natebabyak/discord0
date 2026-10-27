import { type APIInteraction, InteractionType } from "discord-api-types/v10";

import type { InteractionRouter } from "./interactions";

export interface ServerOptions {
  publicKey: string;
  path?: string;
  port?: number;
  /** Host lifecycle hook, required to finish deferred work on serverless hosts. */
  waitUntil?: (completion: Promise<void>) => void;
  maxBodyBytes?: number;
  /** Signature freshness window, in seconds (default: 300). */
  maxTimestampAge?: number;
}

function hex(
  value: string,
  length: number,
): Uint8Array<ArrayBuffer> | undefined {
  if (value.length !== length * 2 || !/^[\da-f]+$/i.test(value))
    return undefined;
  return Uint8Array.from({ length }, (_, index) =>
    Number.parseInt(value.slice(index * 2, index * 2 + 2), 16),
  );
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validOptions(value: unknown, depth = 0): boolean {
  if (value === undefined) return true;
  if (!Array.isArray(value) || depth > 2) return false;
  return value.every((option: unknown) => {
    if (
      !record(option) ||
      typeof option.name !== "string" ||
      typeof option.type !== "number"
    )
      return false;
    if (option.type === 1 || option.type === 2)
      return validOptions(option.options, depth + 1);
    return (
      option.type >= 3 &&
      option.type <= 11 &&
      (typeof option.value === "string" ||
        typeof option.value === "number" ||
        typeof option.value === "boolean")
    );
  });
}

/** Validate the envelope and fields used in dispatch before accepting signed JSON. */
function parseInteraction(value: unknown): APIInteraction | undefined {
  if (
    !record(value) ||
    typeof value.type !== "number" ||
    !Number.isInteger(value.type) ||
    value.type < 1 ||
    value.type > 5
  )
    return undefined;
  if (value.type === InteractionType.Ping) {
    // Pings have no data and only require a pong; no REST callback is sent.
    return value as unknown as APIInteraction;
  }
  if (
    typeof value.id !== "string" ||
    typeof value.application_id !== "string" ||
    typeof value.token !== "string" ||
    value.version !== 1 ||
    !record(value.data)
  )
    return undefined;
  if (
    !/^\d+$/.test(value.id) ||
    !/^\d+$/.test(value.application_id) ||
    !value.token
  )
    return undefined;
  const data = value.data;
  if (
    value.type === InteractionType.ApplicationCommand ||
    value.type === InteractionType.ApplicationCommandAutocomplete
  ) {
    if (
      typeof data.name !== "string" ||
      typeof data.type !== "number" ||
      !validOptions(data.options)
    )
      return undefined;
  } else {
    if (typeof data.custom_id !== "string") return undefined;
    if (
      value.type === InteractionType.MessageComponent &&
      (typeof data.component_type !== "number" ||
        (data.values !== undefined &&
          (!Array.isArray(data.values) ||
            !data.values.every((entry: unknown) => typeof entry === "string"))))
    )
      return undefined;
    if (
      value.type === InteractionType.ModalSubmit &&
      (!Array.isArray(data.components) ||
        !data.components.every((entry: unknown) => {
          if (!record(entry)) return false;
          if (entry.type === 1)
            return (
              Array.isArray(entry.components) &&
              entry.components.every(
                (field: unknown) =>
                  record(field) &&
                  typeof field.custom_id === "string" &&
                  typeof field.value === "string",
              )
            );
          return (
            entry.type === 10 || (entry.type === 18 && record(entry.component))
          );
        }))
    )
      return undefined;
  }
  // Discord signs the payload; retain its full official API type and additive fields.
  return value as unknown as APIInteraction;
}

async function readBody(
  request: Request,
  limit: number,
): Promise<Uint8Array<ArrayBuffer> | undefined> {
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    length += chunk.value.length;
    if (length > limit) {
      await reader.cancel();
      return undefined;
    }
    chunks.push(chunk.value);
  }
  const body = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  return body;
}

/** Fetch-compatible, signed interactions endpoint for Bun or serverless hosts. */
export function createInteractionHandler(
  router: InteractionRouter,
  options: ServerOptions,
): (request: Request) => Promise<Response> {
  const publicKey = hex(options.publicKey, 32);
  if (!publicKey)
    throw new TypeError(
      "publicKey must be a 32-byte Ed25519 public key in hex",
    );
  const limit = options.maxBodyBytes ?? 1_048_576;
  const age = options.maxTimestampAge ?? 300;
  if (!Number.isFinite(limit) || limit < 1 || !Number.isFinite(age) || age <= 0)
    throw new RangeError("Invalid interaction request limits");
  const key = crypto.subtle.importKey("raw", publicKey, "Ed25519", false, [
    "verify",
  ]);

  return async (request) => {
    if (new URL(request.url).pathname !== (options.path ?? "/interactions"))
      return new Response("Not Found", { status: 404 });
    if (request.method !== "POST")
      return new Response("Method Not Allowed", {
        status: 405,
        headers: { Allow: "POST" },
      });
    const signature = hex(request.headers.get("x-signature-ed25519") ?? "", 64);
    const timestamp = request.headers.get("x-signature-timestamp");
    if (
      !signature ||
      !timestamp ||
      !/^\d+$/.test(timestamp) ||
      Math.abs(Date.now() / 1000 - Number(timestamp)) > age
    ) {
      return new Response("Invalid signature", { status: 401 });
    }
    const body = await readBody(request, limit);
    if (!body) return new Response("Request body too large", { status: 413 });
    const prefix = new TextEncoder().encode(timestamp);
    const signed = new Uint8Array(prefix.length + body.length);
    signed.set(prefix);
    signed.set(body, prefix.length);
    if (!(await crypto.subtle.verify("Ed25519", await key, signature, signed)))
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
    options.waitUntil?.(dispatch.completion);
    try {
      return Response.json(await dispatch.response);
    } catch {
      return new Response("Interaction failed", { status: 500 });
    }
  };
}

export function serve(router: InteractionRouter, options: ServerOptions) {
  return Bun.serve({
    port: options.port ?? 3000,
    fetch: createInteractionHandler(router, options),
  });
}

export type RunningServer = ReturnType<typeof serve>;
