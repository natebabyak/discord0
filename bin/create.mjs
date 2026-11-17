#!/usr/bin/env bun

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import {
  cp,
  lstat,
  mkdir,
  readdir,
  readFile,
  writeFile,
} from "node:fs/promises";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const packageDirectory = fileURLToPath(new URL("../", import.meta.url));
const templateDirectory = join(packageDirectory, "template");
const usage = `Usage: bunx discord0 create [directory]
       discord0 dev [entrypoint]
       discord0 sync [entrypoint] (--global | --guild <id>)
       discord0 deploy <cloudflare|vercel|netlify> [entrypoint] [--prod] [--dry-run] [-- <provider flags>]
       node bin/create.mjs <directory>

Copy the bundled serverless template into a new or empty directory.
Omit directory (or use .) to initialize an empty current directory.

Options:
  --global      Sync global commands
  --guild <id>  Sync commands to one server
  --dry-run     Build deployment files without invoking the provider CLI
  --prod        Production on Vercel/Netlify (default: preview/draft).
                Cloudflare Workers always deploy live; this flag has no effect.
  -h, --help    Show this help
`;

async function initialize(directory) {
  const destination = resolve(directory);
  const templateRelative = relative(templateDirectory, destination);
  if (
    !templateRelative ||
    (!isAbsolute(templateRelative) &&
      templateRelative !== ".." &&
      !templateRelative.startsWith(`..${sep}`))
  ) {
    throw new Error("Choose a directory outside the template.");
  }

  let exists = false;
  try {
    const target = await lstat(destination);
    exists = true;
    if (!target.isDirectory() || target.isSymbolicLink())
      throw new Error(`Target is not a regular directory: ${destination}`);
    if ((await readdir(destination)).length)
      throw new Error(`Directory is not empty: ${destination}`);
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT"))
      throw error;
  }

  // Resolve the package's template independently of the caller's cwd.
  const entries = await readdir(templateDirectory);
  const manifest = JSON.parse(
    await readFile(join(templateDirectory, "package.json"), "utf8"),
  );
  const framework = JSON.parse(
    await readFile(join(packageDirectory, "package.json"), "utf8"),
  );
  manifest.name =
    basename(destination)
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 214) || "discord0-app";
  if (manifest.name === framework.name) manifest.name = `${manifest.name}-app`;
  const localPath = relative(destination, packageDirectory)
    .split(sep)
    .join("/");
  manifest.dependencies.discord0 =
    framework.private || !framework.version
      ? `file:${localPath || "."}`
      : `^${framework.version}`;

  if (!exists) {
    await mkdir(dirname(destination), { recursive: true });
    await mkdir(destination);
  }
  // Exclusive creation also protects against files appearing after the check.
  await writeFile(
    join(destination, "package.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
    { flag: "wx" },
  );
  for (const entry of entries) {
    if (entry === "package.json") continue;
    const name = entry === "_gitignore" ? ".gitignore" : entry;
    await cp(join(templateDirectory, entry), join(destination, name), {
      recursive: true,
      force: false,
      errorOnExist: true,
    });
  }
  return destination;
}

const args = process.argv.slice(2);
if (args[0] === "deploy") {
  const result = spawnSync(
    process.versions.bun ? process.execPath : "bun",
    [
      "--no-env-file",
      join(packageDirectory, "bin", "deploy.ts"),
      ...args.slice(1),
    ],
    { stdio: "inherit" },
  );
  if (result.error) console.error(result.error.message);
  process.exit(result.status ?? 1);
}
if (args[0] === "dev" || args[0] === "sync") {
  const command = args[0];
  let parsed;
  try {
    parsed = parseArgs({
      args: args.slice(1),
      allowPositionals: true,
      options: {
        help: { type: "boolean", short: "h" },
        ...(command === "sync"
          ? {
              global: { type: "boolean" },
              guild: { type: "string" },
            }
          : {}),
      },
    });
    if (parsed.values.help) {
      console.log(usage);
      process.exit(0);
    }
    if (parsed.positionals.length > 1)
      throw new Error("Pass at most one entry point.");
    if (command === "sync") {
      if (
        Number(parsed.values.global === true) +
          Number(parsed.values.guild !== undefined) !==
        1
      )
        throw new Error("Choose exactly one scope: --global or --guild <id>.");
      if (
        parsed.values.guild !== undefined &&
        !/^\d{17,20}$/.test(parsed.values.guild)
      )
        throw new Error("--guild requires a Discord server ID (17–20 digits).");
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    console.error(usage);
    process.exit(1);
  }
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
  const result = spawnSync(
    process.versions.bun ? process.execPath : "bun",
    [
      ...(command === "dev" ? ["--hot"] : []),
      "--no-env-file",
      ...[".env", ".env.local"].flatMap((name) => {
        const path = join(projectDirectory, name);
        return existsSync(path) ? [`--env-file=${path}`] : [];
      }),
      join(packageDirectory, "bin", "run.ts"),
      command,
      resolve(entry),
      projectDirectory,
      ...(command === "sync" && parsed.values.guild
        ? [parsed.values.guild]
        : []),
    ],
    { stdio: "inherit", cwd: watchDirectory },
  );
  if (result.error) console.error(result.error.message);
  process.exit(result.status ?? 1);
}
if (args[0] === "create") {
  args.shift();
  if (args.length === 0) args.push(".");
}
if (args.length === 1 && (args[0] === "--help" || args[0] === "-h")) {
  console.log(usage);
} else if (args.length !== 1 || !args[0].trim() || args[0].startsWith("-")) {
  console.error(usage);
  process.exitCode = 1;
} else {
  try {
    const destination = await initialize(args[0]);
    console.log(`Created project at ${destination}

Open the new directory and run:
  bun install

Copy .env.example to .env and fill in your Discord credentials, then run:
  bun run sync --global
  bun dev

Use an HTTPS tunnel for Discord to reach the local /interactions endpoint.
Deploy with bunx discord0 deploy <cloudflare|vercel|netlify>. See README.md for details.`);
  } catch (error) {
    console.error(
      `Could not create project: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
  }
}
