import { logError } from "../errors";
import type { WebhookRequest } from "./context";
import type { WebhookVerifier } from "./types";

/**
 * Options for {@link verifyHmac} to verify HMAC-signed outside-API webhooks.
 *
 * @see [Verifying webhook requests](https://discord0.babyak.dev/guides/webhooks/#verifying-requests)
 */
export interface HmacOptions {
  /**
   * The shared signing secret. Pass a function to read it per request, such
   * as `() => process.env.GITHUB_WEBHOOK_SECRET`; requests answer `503` while
   * it's unset.
   */
  secret: string | (() => string | undefined);
  /** The header that carries the signature, such as `x-hub-signature-256`. */
  header: string;
  /** Text before the signature in the header, such as `sha256=` (default: none). */
  prefix?: string;
  /** Hash algorithm (default: `SHA-256`). */
  algorithm?: "SHA-1" | "SHA-256" | "SHA-512";
  /** How the signature is written (default: `hex`). */
  encoding?: "hex" | "base64";
  /** What was signed (default: the raw body). */
  payload?: (request: WebhookRequest) => Uint8Array | string;
}

function decode(value: string, encoding: "hex" | "base64") {
  if (encoding === "hex") {
    if (!/^(?:[0-9a-f]{2})+$/i.test(value)) return undefined;
    return Uint8Array.from(value.match(/../g)!, (byte) => parseInt(byte, 16));
  }
  try {
    return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
  } catch {
    return undefined;
  }
}

/**
 * Creates a {@link WebhookVerifier} that checks an HMAC signature with Web
 * Crypto's `crypto.subtle.verify`, for `app.webhook()` routes such as GitHub
 * webhooks. A missing, malformed, or wrong signature answers `401`.
 *
 * @example
 * ```ts
 * import { verifyHmac } from "discord0";
 *
 * app.webhook(
 *   "/webhooks/github",
 *   {
 *     verify: verifyHmac({
 *       secret: () => process.env.GITHUB_WEBHOOK_SECRET,
 *       header: "x-hub-signature-256",
 *       prefix: "sha256=",
 *     }),
 *   },
 *   (c) => new Response(null, { status: 202 }),
 * );
 * ```
 *
 * @see [Verifying webhook requests](https://discord0.babyak.dev/guides/webhooks/#verifying-requests)
 */
export function verifyHmac(options: HmacOptions): WebhookVerifier {
  const {
    header,
    prefix = "",
    algorithm = "SHA-256",
    encoding = "hex",
  } = options;
  const keys = new Map<string, Promise<CryptoKey>>();
  const key = (secret: string) => {
    let imported = keys.get(secret);
    if (!imported) {
      imported = crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(secret),
        { name: "HMAC", hash: algorithm },
        false,
        ["verify"],
      );
      keys.clear();
      keys.set(secret, imported);
    }
    return imported;
  };
  return async (request) => {
    const secret =
      typeof options.secret === "function" ? options.secret() : options.secret;
    if (!secret) {
      logError(
        "WEBHOOK_SECRET_UNSET",
        `Webhook ${request.url.pathname}: the HMAC secret is unset`,
      );
      return new Response("Webhook secret is not set", { status: 503 });
    }
    const value = request.headers.get(header)?.trim();
    if (!value?.startsWith(prefix)) return false;
    const signature = decode(value.slice(prefix.length), encoding);
    if (!signature) return false;
    const payload = options.payload?.(request) ?? request.body;
    return crypto.subtle.verify(
      "HMAC",
      await key(secret),
      signature as Uint8Array<ArrayBuffer>,
      (typeof payload === "string"
        ? new TextEncoder().encode(payload)
        : payload) as Uint8Array<ArrayBuffer>,
    );
  };
}
