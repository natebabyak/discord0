import { Discord0Error } from "../errors";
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

/** Import the public key once, then verify timestamped request bytes. */
export function createSignatureVerifier(
  publicKeyHex: string,
  maxTimestampAge: number,
) {
  const publicKey = hex(publicKeyHex, 32);
  if (!publicKey)
    throw new Discord0Error(
      "INVALID_PUBLIC_KEY",
      `publicKey must be a 32-byte Ed25519 public key in hex (64 characters), but it has ${publicKeyHex.length} characters`,
    );
  const key = crypto.subtle.importKey("raw", publicKey, "Ed25519", false, [
    "verify",
  ]);
  return {
    readHeaders(headers: Headers) {
      const timestamp = headers.get("x-signature-timestamp");
      if (
        !timestamp ||
        !/^\d+$/.test(timestamp) ||
        Math.abs(Date.now() / 1000 - Number(timestamp)) > maxTimestampAge
      )
        return undefined;
      const signature = hex(headers.get("x-signature-ed25519") ?? "", 64);
      if (signature) return { timestamp, signature };
    },
    async verify(
      {
        timestamp,
        signature,
      }: { timestamp: string; signature: Uint8Array<ArrayBuffer> },
      body: Uint8Array<ArrayBuffer>,
    ): Promise<boolean> {
      const prefix = new TextEncoder().encode(timestamp);
      const signed = new Uint8Array(prefix.length + body.length);
      signed.set(prefix);
      signed.set(body, prefix.length);
      return crypto.subtle.verify("Ed25519", await key, signature, signed);
    },
  };
}
