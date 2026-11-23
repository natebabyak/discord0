import { parseArgs } from "node:util";

import {
  buildDeployment,
  deploymentEndpoint,
  deploymentHint,
  eventsEndpoint,
  isSelfHosted,
  loadAdapter,
  webhookEndpoints,
} from "../src/deploy";
import { Discord0Error, errorMessage } from "../src/errors";
import { loadConfig, parseGuild, parseScope, resolveSync } from "./config";
import { syncProject } from "./sync";

export const usage = `Usage: discord0 deploy [adapter] [entrypoint] [options] [-- <provider flags>]

Bundles the entry point's default export with the adapter, writes each
app.task() schedule, app.webhook() path, and app.event() endpoint into the
host's config, uploads it with the provider's CLI, then syncs commands. The adapter and entry point
default to adapter and entry in discord0.config.ts; an adapter name loads
@discord0/adapter-<name> instead.

Adapters: cloudflare, vercel, netlify, aws, node, bun
(node and bun build a server to run yourself instead of uploading)

Options:
  --prod        Production on Vercel/Netlify, the prod stage on AWS
                (default: preview/draft, or the dev stage).
                Cloudflare Workers always deploy live; this flag has no effect.
  --dry-run     Build without uploading or syncing
  --scope <global|guild>  Sync scope (default: sync.deploy in the config, or global)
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
      scope: { type: "string" },
      guild: { type: "string" },
      "no-sync": { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (parsed.values.help) return { help: true } as const;
  const [adapter, entry] = parsed.positionals;
  if (
    (adapter !== undefined && !/^[a-z0-9][a-z0-9-]*$/.test(adapter)) ||
    parsed.positionals.length > 2
  )
    throw new Error(usage);
  const guild = parseGuild(parsed.values.guild);
  const scope = parseScope(parsed.values.scope);
  if (guild && scope === "global")
    throw new Error("--guild syncs to one server; drop it or --scope global.");
  return {
    help: false,
    adapter,
    entry,
    dryRun: parsed.values["dry-run"] ?? false,
    prod: parsed.values.prod ?? false,
    scope,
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
  const config = await loadConfig(cwd);
  const entry = options.entry ?? config.entry ?? "src/index.ts";
  // Resolve before building, so a bad sync setting fails fast.
  const target = resolveSync(options, config.sync?.deploy ?? "global", config);
  const adapter = options.adapter
    ? await loadAdapter(options.adapter, cwd)
    : config.adapter;
  if (!adapter)
    throw new Discord0Error(
      "ADAPTER_REQUIRED",
      "Choose an adapter, or set adapter in discord0.config.ts",
      {
        fix: `Pass one, such as discord0 deploy cloudflare, or set adapter in discord0.config.ts.\n\n${usage}`,
      },
    );
  const built = await buildDeployment(adapter, entry, cwd);
  console.log(`Built ${adapter.name} deployment in ${built.directory}`);
  if (built.tasks.length)
    console.log(
      [
        `Scheduled ${built.tasks.length === 1 ? "1 task" : `${built.tasks.length} tasks`}:`,
        ...built.tasks.map(
          (task) => `  ${task.name}  ${task.expression}  (${task.timezone})`,
        ),
        ...built.notes.map((note) => `Note: ${note}`),
      ].join("\n"),
    );
  if (built.webhooks.length)
    console.log(
      [
        `Routed ${built.webhooks.length === 1 ? "1 webhook" : `${built.webhooks.length} webhooks`}:`,
        ...built.webhooks.map(
          (webhook) => `  ${webhook.path}  (${webhook.methods.join(", ")})`,
        ),
      ].join("\n"),
    );
  if (built.events)
    console.log(
      `Routed webhook events at ${built.events.path}: ${built.events.types.join(", ")}`,
    );
  if (isSelfHosted(adapter)) {
    console.log(
      `Start it from that directory with: ${adapter.start.join(" ")}\nSet DISCORD_PUBLIC_KEY and DISCORD_BOT_TOKEN in its environment, and serve it over HTTPS.`,
    );
    if (options.dryRun) return 0;
  } else {
    const command = [
      "x",
      ...adapter.command({ prod: options.prod }),
      ...options.providerArgs,
    ];
    if (options.dryRun) {
      console.log(`From that directory: npx ${command.slice(1).join(" ")}`);
      return 0;
    }
    const result = await run([process.execPath, ...command], built.directory);
    if (result.exitCode !== 0) return result.exitCode;
    const endpoint = deploymentEndpoint(adapter, result.output);
    console.log(
      `\n${endpoint ? `Interactions endpoint: ${endpoint}` : deploymentHint(adapter)}`,
    );
    if (endpoint)
      for (const url of webhookEndpoints(endpoint, built.webhooks))
        console.log(`Webhook endpoint: ${url}`);
    if (endpoint && built.events)
      console.log(
        `Webhook Events URL: ${eventsEndpoint(endpoint, built.events)}\nSet it under Webhooks in the Developer Portal, and enable: ${built.events.types.join(", ")}`,
      );
  }
  if (!target) return 0;
  const synced = await sync(entry, cwd, target.guild);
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
    console.error(errorMessage(error));
    process.exitCode = 1;
  }
}
