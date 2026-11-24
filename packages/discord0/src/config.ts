import type { Adapter } from "./deploy";

/**
 * Where command definitions are registered: `"global"` for every server, or
 * `"guild"` for one test server.
 *
 * @see [Configuration](https://discord0.babyak.dev/guides/configuration/)
 */
export type SyncScope = "global" | "guild";

/**
 * Project settings read from `discord0.config.ts`. CLI flags take precedence.
 *
 * @example
 * ```ts
 * import adapter from "@discord0/adapter-cloudflare";
 * import { defineConfig, type Discord0Config } from "discord0";
 *
 * const config: Discord0Config = {
 *   adapter: adapter(),
 *   guild: process.env.DISCORD_GUILD_ID,
 * };
 * export default defineConfig(config);
 * ```
 *
 * @see [Configuration](https://discord0.babyak.dev/guides/configuration/)
 */
export interface Discord0Config {
  /** The module that default-exports the app (default: `src/index.ts`). */
  entry?: string;
  /**
   * What `discord0 deploy` builds for when no adapter name is passed, such as
   * `adapter()` imported from `@discord0/adapter-cloudflare`.
   */
  adapter?: Adapter;
  /** Test server ID for guild-scoped syncs. */
  guild?: string;
  /** When commands sync automatically. */
  sync?: {
    /**
     * `"guild"` syncs to `guild` when `discord0 dev` starts and whenever command
     * definitions change. Default: `"guild"` when `guild` is set, otherwise off.
     */
    dev?: "guild" | false;
    /** Scope synced after a successful `discord0 deploy` (default: `"global"`). */
    deploy?: SyncScope | false;
  };
}

/**
 * Type-checks a `discord0.config.ts` configuration object and returns it
 * unchanged.
 *
 * @example
 * ```ts
 * import adapter from "@discord0/adapter-cloudflare";
 * import { defineConfig } from "discord0";
 *
 * export default defineConfig({
 *   adapter: adapter(),
 *   guild: process.env.DISCORD_GUILD_ID,
 * });
 * ```
 *
 * @see [Configuration](https://discord0.babyak.dev/guides/configuration/)
 */
export function defineConfig(config: Discord0Config): Discord0Config {
  return config;
}
