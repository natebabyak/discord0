import { InteractionType, type AnyInteraction } from "./types";
import type { InteractionRouter } from "./interactions";

// Bun globals (populated at runtime)
declare const Bun: {
  serve(options: { port: number; fetch(req: Request): Promise<Response> }): {
    port: number;
    stop(closeActiveConnections?: boolean): void;
  };
};

/**
 * Verify the Ed25519 signature Discord sends on every interaction.
 * Uses the Web Crypto API (available in Bun natively).
 */
async function verifySignature(
  publicKey: string,
  signature: string,
  timestamp: string,
  body: string,
): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      hexToBytes(publicKey),
      { name: "Ed25519" },
      false,
      ["verify"],
    );

    return await crypto.subtle.verify(
      "Ed25519",
      key,
      hexToBytes(signature),
      new TextEncoder().encode(timestamp + body).buffer as ArrayBuffer,
    );
  } catch {
    return false;
  }
}

/**
 * Converts a hex string into an ArrayBuffer for Web Crypto APIs.
 */
function hexToBytes(hex: string): ArrayBuffer {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.slice(i, i + 2), 16);
  }
  return bytes.buffer as ArrayBuffer;
}

export interface ServerOptions {
  /** Your bot's public key from the Discord developer portal */
  publicKey: string;
  /** Port to listen on (default: 3000) */
  port?: number;
  /** Path to mount the interactions endpoint on (default: /interactions) */
  path?: string;
}

/**
 * Handle returned by `serve(...)` for lifecycle management.
 */
export interface RunningServer {
  readonly port: number;
  /** Stops the Bun server instance. */
  stop(closeActiveConnections?: boolean): void;
}

/**
 * Start a Bun HTTP server that accepts Discord interaction webhooks,
 * verifies signatures, and routes to your InteractionRouter.
 */
export function serve(
  router: InteractionRouter,
  options: ServerOptions,
): RunningServer {
  const { publicKey, port = 3000, path: routePath = "/interactions" } = options;

  const server = Bun.serve({
    port,
    async fetch(req) {
      const url = new URL(req.url);

      if (req.method !== "POST" || url.pathname !== routePath) {
        return new Response("Not Found", { status: 404 });
      }

      const signature = req.headers.get("x-signature-ed25519");
      const timestamp = req.headers.get("x-signature-timestamp");

      if (!signature || !timestamp) {
        return new Response("Missing signature headers", { status: 401 });
      }

      const rawBody = await req.text();

      const valid = await verifySignature(
        publicKey,
        signature,
        timestamp,
        rawBody,
      );
      if (!valid) {
        return new Response("Invalid signature", { status: 401 });
      }

      let interaction: AnyInteraction;
      try {
        interaction = JSON.parse(rawBody) as AnyInteraction;
      } catch {
        return new Response("Bad JSON", { status: 400 });
      }

      // Pings must be handled synchronously and returned immediately
      if (interaction.type === InteractionType.Ping) {
        return Response.json({ type: 1 });
      }

      // For commands, we respond via the REST API (after ctx.reply/defer),
      // so we return a 202 and let the handler fire in the background.
      // This avoids the 3-second timeout for slow handlers.
      router.handle(interaction).catch((err) => {
        console.error("Unhandled interaction error:", err);
      });

      // Discord accepts 202 here and waits for the webhook callback
      return new Response(null, { status: 202 });
    },
  });

  console.log(`Listening on http://localhost:${server.port}${routePath}`);
  return server;
}
