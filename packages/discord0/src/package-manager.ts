export type PackageManager = "npm" | "pnpm" | "yarn" | "bun";

/**
 * The package manager running discord0, from the user agent that npm, pnpm,
 * Yarn, and Bun set for scripts and `npx`-style runs (default: npm).
 */
export function packageManager(
  userAgent = globalThis.process?.env.npm_config_user_agent,
): PackageManager {
  const name = userAgent?.split("/", 1)[0];
  return name === "pnpm" || name === "yarn" || name === "bun" ? name : "npm";
}

/** The command that installs a package as a dev dependency. */
export function addDevCommand(name: string, manager = packageManager()) {
  return manager === "npm"
    ? `npm install -D ${name}`
    : `${manager} add ${manager === "bun" ? "-d" : "-D"} ${name}`;
}
