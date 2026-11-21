#!/usr/bin/env bun
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";

import { type Adapter, adapters, init } from "./init";

const packageDirectory = join(import.meta.dir, "..");
const usage = `Usage: discord0 <command> [options]

Commands:
  init [directory] [--adapter <name>]   Create a project (default: current directory)
  dev [entrypoint] [--guild <id>]       Serve /interactions locally with hot reload
  deploy <adapter> [entrypoint] [...]   Bundle, upload, and sync commands

Adapters: ${adapters.join(", ")} (default for init: cloudflare)

dev options:
  --guild <id>  Sync commands to one server on start and whenever they change

Run discord0 deploy --help for deploy options.
  -h, --help    Show this help
`;

function fail(message: string): never {
  console.error(message);
  console.error(usage);
  process.exit(1);
}

function guildId(value: string | undefined) {
  if (value !== undefined && !/^\d{17,20}$/.test(value))
    fail("--guild requires a Discord server ID (17–20 digits).");
  return value;
}

function exit(result: ReturnType<typeof spawnSync>): never {
  if (result.error) console.error(result.error.message);
  process.exit(result.status ?? 1);
}

const [command, ...args] = process.argv.slice(2);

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

if (command === "dev") {
  let parsed;
  try {
    parsed = parseArgs({
      args,
      allowPositionals: true,
      options: {
        guild: { type: "string" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
  if (parsed.values.help) {
    console.log(usage);
    process.exit(0);
  }
  if (parsed.positionals.length > 1) fail("Pass at most one entry point.");
  const guild = guildId(parsed.values.guild);
  const entry = parsed.positionals[0] ?? "src/index.ts";
  const projectDirectory = process.cwd();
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
      ],
      { stdio: "inherit", cwd: watchDirectory },
    ),
  );
}

if (command === "init") {
  let parsed;
  try {
    parsed = parseArgs({
      args,
      allowPositionals: true,
      options: {
        adapter: { type: "string", default: "cloudflare" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
  if (parsed.values.help) {
    console.log(usage);
    process.exit(0);
  }
  const directory = parsed.positionals[0] ?? ".";
  const adapter = parsed.values.adapter as Adapter;
  if (parsed.positionals.length > 1 || !directory.trim())
    fail("Pass at most one directory.");
  if (!adapters.includes(adapter))
    fail(`Unknown adapter: ${adapter}. Choose ${adapters.join(", ")}.`);
  try {
    const destination = await init(directory, adapter);
    console.log(`Created project at ${destination}

Open the new directory and run:
  bun install

Copy .env.example to .env and fill in your Discord credentials, then run:
  bun dev --guild YOUR_SERVER_ID

Use an HTTPS tunnel for Discord to reach the local /interactions endpoint.
Deploy with bun run deploy. See README.md for details.`);
    process.exit(0);
  } catch (error) {
    console.error(
      `Could not create project: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exit(1);
  }
}

if (command === "--help" || command === "-h") {
  console.log(usage);
  process.exit(0);
}
fail(command ? `Unknown command: ${command}` : "Choose a command.");
