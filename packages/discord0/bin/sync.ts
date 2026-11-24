import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

import { loadConfig, parseGuild, parseScope, resolveSync } from "./config";
import { canPrompt, promptGuildId, promptSyncScope } from "./prompts";

export const usage = `Usage: discord0 sync [entrypoint] [options]

Registers the app's commands with Discord, replacing the current set in that scope.

Options:
  --scope <global|guild>  Every server (default), or the test server
  --guild <id>            Sync to this server; implies --scope guild.
                          Without it, guild scope uses guild from discord0.config.ts.
  -y, --yes               Accept defaults and skip prompts
  --no-interactive        Never prompt (use defaults, or error on missing required values)
  -h, --help              Show this help`;

/** Sync in a child with the project's env files, keeping secrets out of the provider CLI. */
export function syncProject(
  entry: string,
  cwd: string,
  guild: string | undefined,
) {
  const envFiles = [".env", ".env.local"]
    .map((name) => join(cwd, name))
    .filter((path) => existsSync(path));
  return Bun.spawn(
    [
      process.execPath,
      "--no-env-file",
      ...envFiles.map((path) => `--env-file=${path}`),
      join(import.meta.dir, "dev.ts"),
      "sync",
      resolve(cwd, entry),
      cwd,
      ...(guild ? [guild] : []),
    ],
    { cwd, stdio: ["inherit", "inherit", "inherit"] },
  ).exited;
}

export async function sync(
  args: string[],
  {
    run = syncProject,
    cwd = process.cwd(),
    interactive,
    prompts = {},
  }: {
    run?: typeof syncProject;
    cwd?: string;
    interactive?: boolean;
    prompts?: {
      scope?: typeof promptSyncScope;
      guildId?: typeof promptGuildId;
    };
  } = {},
) {
  const parsed = parseArgs({
    args,
    allowPositionals: true,
    options: {
      scope: { type: "string" },
      guild: { type: "string" },
      yes: { type: "boolean", short: "y" },
      "no-interactive": { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (parsed.values.help) {
    console.log(usage);
    return 0;
  }
  if (parsed.positionals.length > 1) throw new Error(usage);
  let scope = parseScope(parsed.values.scope);
  let guild = parseGuild(parsed.values.guild);
  if (guild && scope === "global")
    throw new Error("--guild syncs to one server; drop it or --scope global.");
  const config = await loadConfig(cwd);
  const mayPrompt =
    !parsed.values.yes &&
    !parsed.values["no-interactive"] &&
    (interactive ?? canPrompt());
  if (mayPrompt) {
    if (scope === undefined && guild === undefined)
      scope = await (prompts.scope ?? promptSyncScope)(config.guild);
    if (scope === "guild" && !guild && !config.guild)
      guild = parseGuild(await (prompts.guildId ?? promptGuildId)());
  }
  const target = resolveSync({ scope, guild }, "global", config);
  const entry = parsed.positionals[0] ?? config.entry ?? "src/index.ts";
  return run(entry, cwd, target ? target.guild : undefined);
}
