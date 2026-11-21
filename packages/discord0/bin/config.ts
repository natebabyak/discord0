import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseEnv } from "node:util";

import type { Discord0Config, SyncScope } from "../src/config";

export const configFiles = [
  "discord0.config.ts",
  "discord0.config.mts",
  "discord0.config.js",
  "discord0.config.mjs",
];

const guildPattern = /^\d{17,20}$/;
const adapterPattern = /^[a-z0-9][a-z0-9-]*$/;

export function parseGuild(value: string | undefined) {
  if (value !== undefined && !guildPattern.test(value))
    throw new Error("--guild requires a Discord server ID (17–20 digits).");
  return value;
}

export function parseScope(value: string | undefined) {
  if (value === undefined || value === "global" || value === "guild")
    return value as SyncScope | undefined;
  throw new Error('--scope must be "global" or "guild".');
}

/** A problem in the config file, as opposed to the command line. */
export class ConfigError extends Error {
  override name = "ConfigError";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function validateConfig(
  value: unknown,
  source = "discord0.config.ts",
): Discord0Config {
  const fail = (message: string): never => {
    throw new ConfigError(`${source}: ${message}`);
  };
  if (!isRecord(value)) return fail("export default defineConfig({ ... })");
  let config = value;
  // `guild: process.env.DISCORD_GUILD_ID` with the variable unset or empty.
  if (
    "guild" in config &&
    (config.guild === undefined || config.guild === "")
  ) {
    config = { ...config };
    delete config.guild;
  }
  for (const key of Object.keys(config))
    if (!["entry", "adapter", "guild", "sync"].includes(key))
      fail(`unknown option "${key}"`);
  const { entry, adapter, guild, sync } = config;
  if (entry !== undefined && (typeof entry !== "string" || !entry.trim()))
    fail("entry must be a file path");
  if (
    adapter !== undefined &&
    (typeof adapter !== "string" || !adapterPattern.test(adapter))
  )
    fail('adapter must be an adapter name, such as "cloudflare"');
  if (
    guild !== undefined &&
    (typeof guild !== "string" || !guildPattern.test(guild))
  )
    fail("guild must be a Discord server ID (17–20 digits)");
  if (sync !== undefined) {
    if (!isRecord(sync)) fail("sync must be an object");
    const scopes = sync as Record<string, unknown>;
    for (const key of Object.keys(scopes))
      if (key !== "dev" && key !== "deploy")
        fail(`unknown option "sync.${key}"`);
    if (
      scopes.dev !== undefined &&
      scopes.dev !== "guild" &&
      scopes.dev !== false
    )
      fail('sync.dev must be "guild" or false');
    if (
      scopes.deploy !== undefined &&
      scopes.deploy !== "global" &&
      scopes.deploy !== "guild" &&
      scopes.deploy !== false
    )
      fail('sync.deploy must be "global", "guild", or false');
    for (const key of ["dev", "deploy"])
      if (scopes[key] === "guild" && guild === undefined)
        fail(`sync.${key} is "guild", so set guild to a server ID`);
  }
  return config as Discord0Config;
}

/**
 * Load the project's config, or `{}` when it has none. It is evaluated with
 * `.env` and `.env.local` (later wins; real environment variables win over
 * both), so it can read `process.env`. Those values are removed afterwards,
 * so the provider CLI that deploy runs still never sees them.
 */
export async function loadConfig(cwd: string): Promise<Discord0Config> {
  const file = configFiles.map((name) => join(cwd, name)).find(existsSync);
  if (!file) return {};
  const preset = new Set(Object.keys(process.env));
  const added = new Set<string>();
  for (const name of [".env", ".env.local"]) {
    const path = join(cwd, name);
    if (!existsSync(path)) continue;
    for (const [key, value] of Object.entries(
      parseEnv(readFileSync(path, "utf8")),
    )) {
      if (preset.has(key) || value === undefined) continue;
      process.env[key] = value;
      added.add(key);
    }
  }
  try {
    const module = await import(pathToFileURL(file).href);
    return validateConfig(module.default, basename(file));
  } finally {
    for (const key of added) delete process.env[key];
  }
}

export interface SyncFlags {
  scope?: SyncScope;
  guild?: string;
  /** false for --no-sync. */
  sync?: boolean;
}

/**
 * Decide what to sync. Flags win over the configured fallback scope; `--guild`
 * implies guild scope. Returns false to skip, or the guild (undefined = global).
 */
export function resolveSync(
  flags: SyncFlags,
  fallback: SyncScope | false,
  config: Discord0Config,
): { guild: string | undefined } | false {
  if (flags.sync === false) return false;
  if (flags.guild) {
    if (flags.scope === "global")
      throw new Error(
        "--guild syncs to one server; drop it or --scope global.",
      );
    return { guild: flags.guild };
  }
  const scope = flags.scope ?? fallback;
  if (scope === false) return false;
  if (scope === "global") return { guild: undefined };
  if (!config.guild)
    throw new Error(
      "Guild sync needs --guild <id>, or guild in discord0.config.ts.",
    );
  return { guild: config.guild };
}

/** The scope `discord0 dev` syncs to when no flag says otherwise. */
export function devSyncScope(config: Discord0Config): "guild" | false {
  return config.sync?.dev ?? (config.guild ? "guild" : false);
}
