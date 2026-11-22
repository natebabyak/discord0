import type { FetchApplication } from "./types";

/** Host-specific defaults adapters apply when the app left an option unset. */
export interface HostDefaults {
  /** Defer slow handlers after this many milliseconds, below 3000. */
  autoDeferAfterMs?: number;
}

/** Apps that accept adapter defaults, such as `Discord`. */
export interface HostConfigurable {
  applyHostDefaults(defaults: HostDefaults): unknown;
}

/** True when `app` can take `applyHostDefaults`. */
export function isHostConfigurable(app: unknown): app is HostConfigurable {
  return (
    typeof app === "object" &&
    app !== null &&
    typeof (app as HostConfigurable).applyHostDefaults === "function"
  );
}

/**
 * Applies adapter defaults when `app` supports them. No-op for plain
 * `FetchApplication` wrappers that aren't a `Discord` instance.
 */
export function applyHostDefaults(
  app: FetchApplication,
  defaults: HostDefaults,
): void {
  if (isHostConfigurable(app)) app.applyHostDefaults(defaults);
}
