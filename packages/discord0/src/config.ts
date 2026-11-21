/** Where command definitions are registered: every server, or one test server. */
export type SyncScope = "global" | "guild";

/** Project settings read from `discord0.config.ts`. CLI flags take precedence. */
export interface Discord0Config {
  /** The module that default-exports the app (default: `src/index.ts`). */
  entry?: string;
  /** Adapter `discord0 deploy` uses when none is passed, such as `"cloudflare"`. */
  adapter?: string;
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

/** Type-checks a config; returns it unchanged. */
export function defineConfig(config: Discord0Config): Discord0Config {
  return config;
}
