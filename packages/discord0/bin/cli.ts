import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";

import { readAppData } from "../src/deploy";
import { Discord0Error, errorMessage as message } from "../src/errors";
import { packageManager } from "../src/package-manager";
import { devSyncScope, loadConfig, parseGuild, resolveSync } from "./config";
import { type AdapterName, adapters, init } from "./init";
import {
  canPrompt,
  PromptCancelledError,
  promptAdapter,
  promptCommand,
  promptDirectory,
  promptTaskName,
} from "./prompts";
import { sync, usage as syncUsage } from "./sync";

const packageDirectory = join(import.meta.dir, "..");
const usage = `Usage: discord0 <command> [options]

Commands:
  init [directory] [--directory <path>] [--adapter <name>]
                                        Create a project (default: current directory)
  dev [entrypoint] [--guild <id>] [--tunnel]
                                        Serve /interactions locally with hot reload
  sync [entrypoint] [--scope <scope>]   Register commands globally or with one server
  deploy [adapter] [entrypoint] [...]   Bundle, upload, schedule tasks, and sync commands
  task [name] [entrypoint] [--name <name>]
                                        Run a scheduled task once, now, with local .env
  test [bun test options]               Run tests with Bun's test runner

Adapters: ${adapters.join(", ")} (default for init: cloudflare)

Settings in discord0.config.ts (entry, adapter, guild, sync) apply when flags
don't override them.

On a TTY with CI unset, missing arguments are prompted (even when defaults exist).
Pass flags to skip specific prompts, or disable all prompts with:
  -y, --yes         Accept defaults and skip prompts
  --no-interactive  Never prompt (use defaults, or error on missing required values)

dev options:
  --guild <id>  Sync commands to one server on start and whenever they change
                (default: guild from the config, unless sync.dev is false)
  --no-sync     Don't sync commands
  --tunnel      Start a Cloudflare Quick Tunnel and print the HTTPS
                /interactions URL for the Developer Portal

Run discord0 sync --help and discord0 deploy --help for their options.
  -h, --help    Show this help
`;

/** Prints the problem and exits. Usage follows unless the error explains its own fix. */
function fail(text: unknown): never {
  if (text instanceof PromptCancelledError) process.exit(130);
  if (text instanceof Discord0Error) console.error(text.message);
  else {
    console.error(typeof text === "string" ? text : message(text));
    console.error(usage);
  }
  process.exit(1);
}

function exit(result: ReturnType<typeof spawnSync>): never {
  if (result.error) console.error(result.error.message);
  process.exit(result.status ?? 1);
}

const rawArgs = process.argv.slice(2);
const nonInteractiveFlags = new Set(["-y", "--yes", "--no-interactive"]);
let command = rawArgs[0];
let args = rawArgs.slice(1);

if (rawArgs.every((arg) => nonInteractiveFlags.has(arg))) {
  const interactive = canPrompt({
    yes: rawArgs.includes("-y") || rawArgs.includes("--yes"),
    noInteractive: rawArgs.includes("--no-interactive"),
  });
  if (interactive) {
    try {
      command = await promptCommand();
      args = [];
    } catch (error) {
      fail(error);
    }
  } else {
    fail("Choose a command.");
  }
}

if (command === "deploy") {
  // The provider CLI never sees local .env secrets; sync loads them itself.
  exit(
    spawnSync(
      process.execPath,
      ["--no-env-file", join(import.meta.dir, "deploy.ts"), ...args],
      { stdio: "inherit" },
    ),
  );
}

if (command === "sync") {
  try {
    process.exit(await sync(args));
  } catch (error) {
    if (error instanceof PromptCancelledError) process.exit(130);
    console.error(message(error));
    if (
      !(error instanceof Discord0Error) &&
      !(error instanceof Error && error.message === syncUsage)
    )
      console.error(`\n${syncUsage}`);
    process.exit(1);
  }
}

if (command === "dev") {
  let parsed;
  try {
    parsed = parseArgs({
      args,
      allowPositionals: true,
      options: {
        guild: { type: "string" },
        "no-sync": { type: "boolean" },
        tunnel: { type: "boolean" },
        yes: { type: "boolean", short: "y" },
        "no-interactive": { type: "boolean" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (error) {
    fail(error);
  }
  if (parsed.values.help) {
    console.log(usage);
    process.exit(0);
  }
  if (parsed.positionals.length > 1) fail("Pass at most one entry point.");
  const projectDirectory = process.cwd();
  let guild: string | undefined;
  let entry: string;
  const tunnel = parsed.values.tunnel ?? false;
  try {
    const config = await loadConfig(projectDirectory);
    const target = resolveSync(
      {
        guild: parseGuild(parsed.values.guild),
        sync: !parsed.values["no-sync"],
      },
      devSyncScope(config),
      config,
    );
    guild = target ? target.guild : undefined;
    if (!target && !parsed.values["no-sync"])
      console.log(
        "Commands won't sync. Set DISCORD_GUILD_ID in .env, pass --guild <id>, or set guild in discord0.config.ts.",
      );
    entry = parsed.positionals[0] ?? config.entry ?? "src/index.ts";
  } catch (error) {
    fail(error);
  }
  // Bun watches only files below its startup directory, including linked packages.
  let watchDirectory = projectDirectory;
  while (true) {
    const path = relative(watchDirectory, packageDirectory);
    if (!isAbsolute(path) && path !== ".." && !path.startsWith(`..${sep}`))
      break;
    const parent = dirname(watchDirectory);
    if (parent === watchDirectory) break;
    watchDirectory = parent;
  }
  exit(
    spawnSync(
      process.execPath,
      [
        "--hot",
        "--no-env-file",
        ...[".env", ".env.local"].flatMap((name) => {
          const path = join(projectDirectory, name);
          return existsSync(path) ? [`--env-file=${path}`] : [];
        }),
        join(import.meta.dir, "dev.ts"),
        "dev",
        resolve(entry),
        projectDirectory,
        ...(guild ? [guild] : []),
        ...(tunnel ? ["--tunnel"] : []),
      ],
      { stdio: "inherit", cwd: watchDirectory },
    ),
  );
}

if (command === "task") {
  let parsed;
  try {
    parsed = parseArgs({
      args,
      allowPositionals: true,
      options: {
        name: { type: "string" },
        yes: { type: "boolean", short: "y" },
        "no-interactive": { type: "boolean" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (error) {
    fail(error);
  }
  if (parsed.values.help) {
    console.log(usage);
    process.exit(0);
  }
  let name: string | undefined;
  let entryArgument: string | undefined;
  if (parsed.values.name !== undefined) {
    if (parsed.positionals.length > 1)
      fail("Pass a task name and at most one entry point.");
    name = parsed.values.name.trim() || undefined;
    entryArgument = parsed.positionals[0];
  } else {
    if (parsed.positionals.length > 2)
      fail("Pass a task name and at most one entry point.");
    [name, entryArgument] = parsed.positionals;
  }
  const projectDirectory = process.cwd();
  let entry: string;
  try {
    const config = await loadConfig(projectDirectory);
    entry = entryArgument ?? config.entry ?? "src/index.ts";
    if (!name) {
      const interactive = canPrompt({
        yes: parsed.values.yes,
        noInteractive: parsed.values["no-interactive"],
      });
      if (!interactive) fail("Pass a task name and at most one entry point.");
      const { tasks } = await readAppData(entry, projectDirectory);
      if (!tasks.length)
        fail(
          new Discord0Error(
            "UNKNOWN_TASK",
            "The exported app has no scheduled tasks",
            { fix: "Register one with app.task()." },
          ),
        );
      name = await promptTaskName(tasks);
    }
  } catch (error) {
    fail(error);
  }
  exit(
    spawnSync(
      process.execPath,
      [
        "--no-env-file",
        ...[".env", ".env.local"].flatMap((file) => {
          const path = join(projectDirectory, file);
          return existsSync(path) ? [`--env-file=${path}`] : [];
        }),
        join(import.meta.dir, "dev.ts"),
        "task",
        resolve(entry),
        projectDirectory,
        name,
      ],
      { stdio: "inherit" },
    ),
  );
}

if (command === "test") {
  // Bun's test runner on the Bun the CLI runs on, so npm, pnpm, and Yarn
  // projects need no Bun of their own. Arguments pass through to `bun test`.
  exit(
    spawnSync(process.execPath, ["test", ...args], {
      stdio: "inherit",
    }),
  );
}

if (command === "init") {
  let parsed;
  try {
    parsed = parseArgs({
      args,
      allowPositionals: true,
      options: {
        adapter: { type: "string" },
        directory: { type: "string" },
        yes: { type: "boolean", short: "y" },
        "no-interactive": { type: "boolean" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (error) {
    fail(error);
  }
  if (parsed.values.help) {
    console.log(usage);
    process.exit(0);
  }
  if (
    parsed.positionals.length > 1 ||
    (parsed.values.directory !== undefined && parsed.positionals.length > 0)
  )
    fail("Pass at most one directory.");
  const providedDirectory = parsed.values.directory ?? parsed.positionals[0];
  if (providedDirectory !== undefined && !providedDirectory.trim())
    fail("Pass at most one directory.");
  const providedAdapter = parsed.values.adapter;
  if (
    providedAdapter !== undefined &&
    !adapters.includes(providedAdapter as AdapterName)
  )
    fail(`Unknown adapter: ${providedAdapter}. Choose ${adapters.join(", ")}.`);

  const interactive = canPrompt({
    yes: parsed.values.yes,
    noInteractive: parsed.values["no-interactive"],
  });
  let directory: string;
  let adapter: AdapterName;
  try {
    directory =
      providedDirectory ?? (interactive ? await promptDirectory(".") : ".");
    adapter =
      (providedAdapter as AdapterName | undefined) ??
      (interactive
        ? await promptAdapter({
            initialValue: "cloudflare",
            showDefaultHint: true,
          })
        : "cloudflare");
  } catch (error) {
    fail(error);
  }
  try {
    const destination = await init(directory, adapter);
    const manager = packageManager();
    console.log(`Created project at ${destination}

Open the new directory and run:
  ${manager} install

Copy .env.example to .env and fill in your Discord credentials and test
server ID (DISCORD_GUILD_ID), then run:
  npx discord0 dev --tunnel

Or: ${manager} run dev -- --tunnel

Deploy with ${manager} run deploy.`);
    process.exit(0);
  } catch (error) {
    console.error(`Could not create project: ${message(error)}`);
    process.exit(1);
  }
}

if (command === "--help" || command === "-h") {
  console.log(usage);
  process.exit(0);
}
fail(command ? `Unknown command: ${command}` : "Choose a command.");
