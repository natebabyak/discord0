import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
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
import { parseArgs, stripVTControlCharacters } from "node:util";

const providers = ["cloudflare", "vercel", "netlify"] as const;
export type Provider = (typeof providers)[number];
const usage = `Usage: discord0 deploy <cloudflare|vercel|netlify> [entrypoint] [--prod] [--dry-run] [-- <provider flags>]

--prod     Deploy to production on Vercel and Netlify (default: preview/draft).
           Cloudflare Workers always deploy live; --prod has no effect.
--dry-run  Build without invoking the provider CLI.
Provider flags after -- pass through unchanged.`;

function isProvider(value: string | undefined): value is Provider {
  return providers.some((provider) => provider === value);
}

export function parseDeployArgs(args: string[]) {
  const separator = args.indexOf("--");
  const parsed = parseArgs({
    args: separator < 0 ? args : args.slice(0, separator),
    allowPositionals: true,
    options: {
      "dry-run": { type: "boolean" },
      prod: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (parsed.values.help) return { help: true } as const;
  const [provider, entry = "src/index.ts"] = parsed.positionals;
  if (!isProvider(provider) || parsed.positionals.length > 2)
    throw new Error(usage);
  return {
    help: false,
    provider,
    entry,
    dryRun: parsed.values["dry-run"] ?? false,
    prod: parsed.values.prod ?? false,
    providerArgs: separator < 0 ? [] : args.slice(separator + 1),
  } as const;
}

/** Build only application code, never copy local env files or the source tree. */
export async function buildDeployment(
  provider: Provider,
  entry: string,
  cwd = process.cwd(),
) {
  if (!providers.includes(provider))
    throw new Error("Unsupported deployment provider");
  const source = resolve(cwd, entry);
  if (!(await stat(source)).isFile())
    throw new Error(`Entry point is not a file: ${source}`);
  const manifest = JSON.parse(
    await readFile(join(cwd, "package.json"), "utf8"),
  );
  const output = resolve(cwd, ".discord0", provider);
  const sourceRelative = relative(resolve(cwd, ".discord0"), source);
  if (
    !isAbsolute(sourceRelative) &&
    sourceRelative !== ".." &&
    !sourceRelative.startsWith(`..${sep}`)
  )
    throw new Error(
      "Choose an entry point outside .discord0 (generated deployment files).",
    );
  const adapter = fileURLToPath(
    new URL(`../src/adapters/${provider}.ts`, import.meta.url),
  );
  const importPath = (path: string) =>
    JSON.stringify(path.replaceAll("\\", "/"));
  const wrapper = [
    `import { app } from ${importPath(source)};`,
    `import { ${provider}Adapter } from ${importPath(adapter)};`,
    ...(provider === "vercel"
      ? ['import { waitUntil } from "@vercel/functions";']
      : []),
    `if (!app || typeof app.fetch !== "function") throw new Error("The entry point must export an app with fetch(request, execution)");`,
    `export default ${provider}Adapter(app${provider === "vercel" ? ", waitUntil" : ""});`,
    ...(provider === "netlify"
      ? ['export const config = { path: "/interactions" };']
      : []),
  ].join("\n");
  const filename =
    provider === "cloudflare"
      ? "worker.mjs"
      : provider === "vercel"
        ? "api/interactions.mjs"
        : "functions/interactions.mjs";
  const built = await Bun.build({
    throw: false,
    entrypoints: ["discord0:deployment"],
    target: provider === "cloudflare" ? "browser" : "node",
    format: "esm",
    env: "disable",
    external: provider === "vercel" ? ["@vercel/functions"] : [],
    plugins: [
      {
        name: "discord0-deployment",
        setup(build) {
          build.onResolve({ filter: /^discord0:deployment$/ }, () => ({
            path: "entry",
            namespace: "discord0",
          }));
          build.onLoad({ filter: /.*/, namespace: "discord0" }, () => ({
            contents: wrapper,
            loader: "ts",
            resolveDir: cwd,
          }));
        },
      },
    ],
  });
  if (!built.success)
    throw new AggregateError(built.logs, "Deployment build failed");
  if (built.outputs.length !== 1)
    throw new Error(
      "Deployment requires a single JavaScript bundle; asset imports are not supported.",
    );
  await mkdir(dirname(join(output, filename)), { recursive: true });
  await writeFile(join(output, filename), await built.outputs[0]!.text());
  const json = (name: string, value: unknown) =>
    writeFile(join(output, name), JSON.stringify(value, null, 2) + "\n");
  const name =
    String(manifest.name ?? basename(cwd))
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 63) || "discord0-app";
  await json("package.json", {
    name,
    private: true,
    type: "module",
    ...(provider !== "cloudflare" ? { engines: { node: "22.x" } } : {}),
    ...(provider === "vercel"
      ? { dependencies: { "@vercel/functions": "^3.0.0" } }
      : {}),
  });
  if (provider === "cloudflare") {
    await json("wrangler.json", {
      name,
      main: filename,
      compatibility_date: "2026-11-03",
      compatibility_flags: ["nodejs_compat"],
      workers_dev: true,
    });
  } else if (provider === "vercel") {
    await json("vercel.json", {
      framework: null,
      rewrites: [{ source: "/interactions", destination: "/api/interactions" }],
    });
  } else {
    await mkdir(join(output, "public"), { recursive: true });
    await writeFile(
      join(output, "public", "index.html"),
      "Discord0 interactions endpoint: /interactions\n",
    );
    await writeFile(
      join(output, "netlify.toml"),
      '[build]\n  publish = "public"\n[functions]\n  directory = "functions"\n  node_bundler = "esbuild"\n',
    );
  }
  const cli =
    provider === "cloudflare"
      ? "wrangler"
      : provider === "netlify"
        ? "netlify-cli"
        : "vercel";
  return { directory: output, command: ["x", cli, "deploy"] };
}

export function deploymentEndpoint(provider: Provider, output: string) {
  const text = stripVTControlCharacters(output);
  const https = String.raw`(https://[^\s<>"'\x00-\x1f]+)`;
  const patterns = {
    cloudflare: [String.raw`https://[a-z0-9.-]+\.workers\.dev\b/?`],
    vercel: [
      String.raw`"productionUrl"\s*:\s*"${https}`,
      String.raw`"url"\s*:\s*"${https}`,
      String.raw`Aliased:\s*${https}`,
      String.raw`Production:\s*${https}`,
      String.raw`Preview:\s*${https}`,
      String.raw`^\s*${https}\s*$`,
    ],
    netlify: [
      String.raw`"url"\s*:\s*"${https}`,
      String.raw`"deploy_url"\s*:\s*"${https}`,
      String.raw`(?:Deployed to production URL|Production URL):\s*<?${https}`,
      String.raw`(?:Website draft URL|Draft URL):\s*<?${https}`,
      String.raw`Deployed draft to\s+${https}`,
      String.raw`Website URL:\s*<?${https}`,
      String.raw`Unique deploy URL:\s*<?${https}`,
    ],
  } satisfies Record<Provider, string[]>;
  for (const pattern of patterns[provider]) {
    const match = new RegExp(pattern, "im").exec(text);
    if (!match) continue;
    try {
      const url = new URL(match[1] ?? match[0]);
      if (url.protocol === "https:" && !url.username && !url.password)
        return new URL("/interactions", url).href;
    } catch {
      // Provider output is untrusted; use the hint if its URL is malformed.
    }
  }
}

export function deploymentHint(provider: Provider) {
  const sources = {
    cloudflare:
      "the *.workers.dev URL from Wrangler output or the Cloudflare dashboard",
    vercel: "the Production domain in the Vercel project dashboard",
    netlify: "the site URL from `netlify-cli status` or the Netlify dashboard",
  } satisfies Record<Provider, string>;
  return `Could not find a deployment URL. Use ${sources[provider]} and append /interactions.`;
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

export async function deploy(args: string[], run = runProvider) {
  const options = parseDeployArgs(args);
  if (options.help) {
    console.log(usage);
    return 0;
  }
  const built = await buildDeployment(options.provider, options.entry);
  const command = [
    ...built.command,
    ...(options.prod && options.provider !== "cloudflare" ? ["--prod"] : []),
    ...options.providerArgs,
  ];
  console.log(`Built ${options.provider} deployment in ${built.directory}`);
  if (options.dryRun) {
    console.log(`From that directory: bun ${command.join(" ")}`);
    return 0;
  }
  const result = await run([process.execPath, ...command], built.directory);
  if (result.exitCode === 0) {
    const endpoint = deploymentEndpoint(options.provider, result.output);
    console.log(
      `\n${endpoint ? `Interactions endpoint: ${endpoint}` : deploymentHint(options.provider)}`,
    );
  }
  return result.exitCode;
}

if (import.meta.main) {
  try {
    process.exitCode = await deploy(process.argv.slice(2));
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
}
