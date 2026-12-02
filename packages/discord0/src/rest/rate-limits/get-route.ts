export async function getRoute(
  method: string,
  pathname: string,
): Promise<{ route: string; major: string }> {
  const path = pathname.replace(/^\/api\/v\d+/, "");
  const [, resource, id, credential] = path.split("/");
  let major = "none";
  if (resource === "channels" || resource === "guilds") {
    major = `${resource}/${id}`;
  } else if (resource === "webhooks" || resource === "interactions") {
    let tokenHash = "";
    if (credential) {
      const digest = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(credential),
      );
      tokenHash = Array.from(new Uint8Array(digest), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("");
    }
    major = `${resource}/${id}/${tokenHash}`;
  }
  const normalized = path
    .replace(/^(\/webhooks\/)[^/]+\/[^/]+/, "$1:id/:token")
    .replace(/^(\/interactions\/)[^/]+\/[^/]+/, "$1:id/:token")
    .replace(/\d{16,22}/g, ":id");
  return { route: `${method}:${normalized}`, major };
}
