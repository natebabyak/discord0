let keys: Promise<{ privateKey: CryptoKey; publicKey: string }> | undefined;

/** One Ed25519 key pair per test run, made on first use. */
export function testKeys(): Promise<{
  privateKey: CryptoKey;
  publicKey: string;
}> {
  keys ??= (async () => {
    const pair = (await crypto.subtle.generateKey("Ed25519", true, [
      "sign",
      "verify",
    ])) as CryptoKeyPair;
    const raw = new Uint8Array(
      await crypto.subtle.exportKey("raw", pair.publicKey),
    );
    return { privateKey: pair.privateKey, publicKey: toHex(raw) };
  })();
  return keys;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

/**
 * Options for `client.sign(body, init)` when constructing signed HTTP requests
 * for `/interactions` or `/events` in tests.
 *
 * @see [Other endpoints](https://discord0.babyak.dev/guides/testing/#other-endpoints)
 */
export interface SignInit {
  /** Request path (default: the app's interactions path). */
  path?: string;
  /** Unix seconds to sign with (default: now). */
  timestamp?: number;
}

/** A POST request signed the way Discord signs interactions and events. */
export async function signRequest(
  body: unknown,
  path: string,
  timestamp = Math.floor(Date.now() / 1000),
): Promise<Request> {
  const { privateKey } = await testKeys();
  const text = typeof body === "string" ? body : JSON.stringify(body);
  const stamp = String(timestamp);
  const signature = await crypto.subtle.sign(
    "Ed25519",
    privateKey,
    new TextEncoder().encode(stamp + text),
  );
  return new Request(new URL(path, "http://discord0.test").href, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-signature-ed25519": toHex(new Uint8Array(signature)),
      "x-signature-timestamp": stamp,
    },
    body: text,
  });
}
