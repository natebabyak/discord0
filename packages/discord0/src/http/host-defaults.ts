import type { FetchApplication } from "./types";

/**
 * Host-specific defaults that deployment adapters apply when the app left an
 * option unset (such as `autoDeferAfterMs` tuned for cold starts).
 *
 * @see [Per-host defaults](https://discord0.babyak.dev/guides/deferred-work/#per-host-defaults)
 */
export interface HostDefaults {
  /** Defer slow handlers after this many milliseconds, below 3000. */
  autoDeferAfterMs?: number;
}

/**
 * Structural interface for apps that accept adapter defaults, such as `Discord`.
 *
 * @see [Per-host defaults](https://discord0.babyak.dev/guides/deferred-work/#per-host-defaults)
 */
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
 * Applies host-specific adapter defaults (such as `autoDeferAfterMs`) when
 * `app` supports them and the user did not set them explicitly. No-op for plain
 * {@link FetchApplication} wrappers.
 *
 * @example
 * ```ts
 * import { applyHostDefaults, type FetchApplication } from "discord0";
 *
 * export function customAdapter(app: FetchApplication) {
 *   applyHostDefaults(app, { autoDeferAfterMs: 1000 });
 *   return { fetch: (req: Request) => app.fetch(req) };
 * }
 * ```
 *
 * @see [Per-host defaults](https://discord0.babyak.dev/guides/deferred-work/#per-host-defaults)
 */
export function applyHostDefaults(
  app: FetchApplication,
  defaults: HostDefaults,
): void {
  if (isHostConfigurable(app)) app.applyHostDefaults(defaults);
}
