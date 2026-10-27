export function getRoute(request: Request): { route: string; major: string } {
  const path = new URL(request.url).pathname.replace(/^\/api\/v\d+/, "");
  const parts = path.split("/");
  const major =
    parts[1] === "channels" || parts[1] === "guilds"
      ? `${parts[1]}/${parts[2]}`
      : parts[1] === "webhooks" || parts[1] === "interactions"
        ? `${parts[1]}/${parts[2]}/${parts[3] ?? ""}`
        : "none";
  const normalized = path
    .replace(/^(\/webhooks\/)[^/]+\/[^/]+/, "$1:id/:token")
    .replace(/^(\/interactions\/)[^/]+\/[^/]+/, "$1:id/:token")
    .replace(/\d{16,22}/g, ":id");
  const route = `${request.method}:${normalized}`;
  return { route, major };
}
