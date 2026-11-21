import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

import {
  buildDeployment,
  deploymentEndpoint,
  deploymentHint,
  resolveAdapter,
} from "../src/deploy";

export const usage = `Usage: discord0 deploy <adapter> [entrypoint] [options] [-- <provider flags>]

Bundles the entry point's default export with @discord0/adapter-<name>, uploads it
with the provider's CLI, then syncs commands.

Adapters: cloudflare, vercel, netlify, aws (install @discord0/adapter-<name> first)

Options:
  --prod        Production on Vercel/Netlify, the prod stage on AWS
                (default: preview/draft, or the dev stage).
                Cloudflare Workers always deploy live; this flag has no effect.
  --dry-run     Build without uploading or syncing
  --guild <id>  Sync commands to one server instead of globally
  --no-sync     Skip command sync
  -h, --help    Show this help
Provider flags after -- pass through unchanged.`;

export function parseDeployArgs(args: string[]) {
  const separator = args.indexOf("--");
  const parsed = parseArgs({
    args: separator < 0 ? args : args.slice(0, separator),
    allowPositionals: true,
    options: {
      "dry-run": { type: "boolean" },
      prod: { type: "boolean" },
      guild: { type: "string" },
      "no-sync": { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (parsed.values.help) return { help: true } as const;
  const [adapter, entry = "src/index.ts"] = parsed.positionals;
  if (
    !adapter ||
    !/^[a-z0-9][a-z0-9-]*$/.test(adapter) ||
    parsed.positionals.length > 2
  )
    throw new Error(usage);
  const guild = parsed.values.guild;
  if (guild !== undefined && !/^\d{17,20}$/.test(guild))
    throw new Error("--guild requires a Discord server ID (17–20 digits).");
  return {
    help: false,
    adapter,
    entry,
    dryRun: parsed.values["dry-run"] ?? false,
    prod: parsed.values.prod ?? false,
    guild,
    sync: !parsed.values["no-sync"],
    providerArgs: separator < 0 ? [] : args.slice(separator + 1),
  } as const;
}

export async function runProvider(command: string[], cwd: string) {
  // Netlify checks stdout.isTTY before offering login and project prompts.
  if (
    process.stdin.isTTY &&
    process.stdout.isTTY &&
    process.platform !== "win32"
  )
    return runInteractiveProvider(command, cwd);
  const child = Bun.spawn(command, {
    cwd,
    stdin: "inherit",
    stdout: "pipe",
    stderr: "pipe",
  });
  async function mirror(
    stream: ReadableStream<Uint8Array>,
    destination: NodeJS.WriteStream,
  ) {
    const decoder = new TextDecoder();
    let output = "";
    for await (const chunk of stream) {
      destination.write(chunk);
      output += decoder.decode(chunk, { stream: true });
    }
    return output + decoder.decode();
  }
  const [exitCode, stdout, stderr] = await Promise.all([
    child.exited,
    mirror(child.stdout, process.stdout),
    mirror(child.stderr, process.stderr),
  ]);
  return { exitCode, output: `${stdout}\n${stderr}` };
}

async function runInteractiveProvider(command: string[], cwd: string) {
  const decoder = new TextDecoder();
  let output = "";
  await using terminal = new Bun.Terminal({
    cols: process.stdout.columns,
    rows: process.stdout.rows,
    data(_terminal, chunk) {
      process.stdout.write(chunk);
      output += decoder.decode(chunk, { stream: true });
    },
  });
  const child = Bun.spawn(command, { cwd, terminal });
  const wasRaw = process.stdin.isRaw;
  const wasFlowing = process.stdin.readableFlowing;
  const input = (chunk: Buffer) => {
    terminal.write(chunk);
  };
  const resize = () =>
    terminal.resize(process.stdout.columns, process.stdout.rows);
  try {
    process.stdin.setRawMode(true);
    process.stdin.on("data", input);
    process.stdout.on("resize", resize);
    const exitCode = await child.exited;
    return { exitCode, output: output + decoder.decode() };
  } finally {
    process.stdin.off("data", input);
    process.stdout.off("resize", resize);
    process.stdin.setRawMode(wasRaw);
    if (!wasFlowing) process.stdin.pause();
    if (child.exitCode === null) child.kill();
  }
}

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

export async function deploy(
  args: string[],
  {
    run = runProvider,
    sync = syncProject,
    cwd = process.cwd(),
  }: {
    run?: typeof runProvider;
    sync?: typeof syncProject;
    cwd?: string;
  } = {},
) {
  const options = parseDeployArgs(args);
  if (options.help) {
    console.log(usage);
    return 0;
  }
  const adapter = await resolveAdapter(options.adapter, cwd);
  const built = await buildDeployment(adapter, options.entry, cwd);
  const command = [
    "x",
    ...adapter.target.command({ prod: options.prod }),
    ...options.providerArgs,
  ];
  console.log(`Built ${adapter.target.name} deployment in ${built.directory}`);
  if (options.dryRun) {
    console.log(`From that directory: bun ${command.join(" ")}`);
    return 0;
  }
  const result = await run([process.execPath, ...command], built.directory);
  if (result.exitCode !== 0) return result.exitCode;
  const endpoint = deploymentEndpoint(adapter.target, result.output);
  console.log(
    `\n${endpoint ? `Interactions endpoint: ${endpoint}` : deploymentHint(adapter.target)}`,
  );
  if (!options.sync) return 0;
  const synced = await sync(options.entry, cwd, options.guild);
  if (synced !== 0)
    console.error(
      "Deployed, but command sync failed. Set DISCORD_BOT_TOKEN in .env, or pass --no-sync.",
    );
  return synced;
}

if (import.meta.main) {
  try {
    process.exitCode = await deploy(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
