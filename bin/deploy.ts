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
import { parseArgs } from "node:util";

const providers = ["cloudflare", "vercel", "netlify"] as const;
export type Provider = (typeof providers)[number];
const usage =
  "Usage: discord0 deploy <cloudflare|vercel|netlify> [entrypoint] [--dry-run] [-- <provider flags>]";

export function parseDeployArgs(args: string[]) {
  const separator = args.indexOf("--");
  const parsed = parseArgs({
    args: separator < 0 ? args : args.slice(0, separator),
    allowPositionals: true,
    options: {
      "dry-run": { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (parsed.values.help) return { help: true } as const;
  const [provider, entry = "src/index.ts"] = parsed.positionals;
  if (
    !providers.includes(provider as Provider) ||
    parsed.positionals.length > 2
  )
    throw new Error(usage);
  return {
    help: false,
    provider: provider as Provider,
    entry,
    dryRun: parsed.values["dry-run"] ?? false,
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

export async function deploy(
  args: string[],
  run = (command: string[], cwd: string) => {
    const child = Bun.spawn(command, {
      cwd,
      stdin: "inherit",
      stdout: "inherit",
      stderr: "inherit",
    });
    return child.exited;
  },
) {
  const options = parseDeployArgs(args);
  if (options.help) {
    console.log(usage);
    return 0;
  }
  const built = await buildDeployment(options.provider, options.entry);
  console.log(`Built ${options.provider} deployment in ${built.directory}`);
  if (options.dryRun) {
    console.log(
      `From that directory: bun ${[...built.command, ...options.providerArgs].join(" ")}`,
    );
    return 0;
  }
  return run(
    [process.execPath, ...built.command, ...options.providerArgs],
    built.directory,
  );
}

if (import.meta.main) {
  try {
    process.exitCode = await deploy(process.argv.slice(2));
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
}
