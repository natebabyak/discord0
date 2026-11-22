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
import { stripVTControlCharacters } from "node:util";

import { addDevCommand } from "./package-manager";

interface AdapterBase {
  /** Name shown in CLI output, and the build directory `.discord0/<name>`. */
  name: string;
  /**
   * The module, as an absolute path or `file:` URL such as
   * `import.meta.resolve("./index.ts")`, and its named export that wraps the
   * app: `(app) => handler`.
   */
  runtime: { module: string; export: string };
  /** Bun.build target for the bundle. */
  platform: "browser" | "node" | "bun";
  /** Bundle path inside the build directory, such as `worker.mjs`. */
  output: string;
  /** Modules the host installs instead of bundling. */
  external?: string[];
  /** Extra source appended to the generated entry module; `handler` is the adapted app. */
  entry?: string;
  /** Host config files, keyed by path inside the build directory. */
  files?(project: { name: string }): Record<string, string>;
}

/** An adapter whose build `discord0 deploy` uploads with the provider's CLI. */
export interface HostedAdapter extends AdapterBase {
  /** The provider CLI and its arguments that upload the build directory, as run by `npx`. */
  command(options: { prod: boolean }): string[];
  /** Regular expressions, tried in order, whose first group or match is the host URL. */
  urlPatterns: string[];
  /** Where to find the URL when the CLI output has none. */
  urlHint: string;
}

/** An adapter whose build is a server you run yourself. */
export interface SelfHostedAdapter extends AdapterBase {
  /** The command, run in the build directory, that starts the server. */
  start: string[];
}

/**
 * What an adapter package's default export returns. Set it as `adapter` in
 * `discord0.config.ts`, like `adapter: adapter()`.
 */
export type Adapter = HostedAdapter | SelfHostedAdapter;

const identifier = /^[A-Za-z_$][\w$]*$/;
const adapterName = /^[a-z0-9][a-z0-9-]*$/;

/** Throws unless `value` is an adapter; `source` names it in the error. */
export function assertAdapter(
  value: unknown,
  source: string,
): asserts value is Adapter {
  const adapter = value as Partial<HostedAdapter & SelfHostedAdapter> | null;
  const valid =
    typeof adapter === "object" &&
    adapter !== null &&
    typeof adapter.name === "string" &&
    adapterName.test(adapter.name) &&
    typeof adapter.runtime?.module === "string" &&
    typeof adapter.runtime.export === "string" &&
    identifier.test(adapter.runtime.export) &&
    typeof adapter.output === "string" &&
    (adapter.files === undefined || typeof adapter.files === "function") &&
    (Array.isArray(adapter.start) || typeof adapter.command === "function");
  if (!valid)
    throw new Error(
      `${source} must be an adapter, such as adapter() from @discord0/adapter-cloudflare`,
    );
}

export function isSelfHosted(adapter: Adapter): adapter is SelfHostedAdapter {
  return "start" in adapter;
}

/** Load @discord0/adapter-<name> from the project and call its default export. */
export async function loadAdapter(name: string, cwd: string): Promise<Adapter> {
  const specifier = `@discord0/adapter-${name}`;
  let path: string;
  try {
    path = Bun.resolveSync(specifier, cwd);
  } catch {
    throw new Error(
      `Could not find ${specifier}. Install it with: ${addDevCommand(specifier)}`,
    );
  }
  const create: unknown = (await import(path)).default;
  if (typeof create !== "function")
    throw new Error(`${specifier} must export default an adapter function`);
  const adapter: unknown = create();
  assertAdapter(adapter, `${specifier}'s default export`);
  return adapter;
}

function projectName(manifest: { name?: unknown }, cwd: string) {
  return (
    String(manifest.name ?? basename(cwd))
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 63) || "discord0-app"
  );
}

/** Build only application code, never copy local env files or the source tree. */
export async function buildDeployment(
  adapter: Adapter,
  entry: string,
  cwd = process.cwd(),
) {
  const source = resolve(cwd, entry);
  if (!(await stat(source)).isFile())
    throw new Error(`Entry point is not a file: ${source}`);
  const manifest = JSON.parse(
    await readFile(join(cwd, "package.json"), "utf8"),
  );
  const generated = resolve(cwd, ".discord0");
  const sourceRelative = relative(generated, source);
  if (
    !isAbsolute(sourceRelative) &&
    sourceRelative !== ".." &&
    !sourceRelative.startsWith(`..${sep}`)
  )
    throw new Error(
      "Choose an entry point outside .discord0 (generated deployment files).",
    );
  const output = join(generated, adapter.name);
  const importPath = (path: string) =>
    JSON.stringify(path.replaceAll("\\", "/"));
  const { module } = adapter.runtime;
  const runtime = module.startsWith("file:") ? fileURLToPath(module) : module;
  const wrapper = [
    `import app from ${importPath(source)};`,
    `import { ${adapter.runtime.export} as adapt } from ${importPath(runtime)};`,
    `if (!app || typeof app.fetch !== "function") throw new Error("The entry point must export default an app with fetch(request, execution)");`,
    `const handler = adapt(app);`,
    `export default handler;`,
    adapter.entry ?? "",
  ].join("\n");
  const built = await Bun.build({
    throw: false,
    entrypoints: ["discord0:deployment"],
    target: adapter.platform,
    format: "esm",
    env: "disable",
    external: adapter.external ?? [],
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
  const files = {
    [adapter.output]: await built.outputs[0]!.text(),
    ...adapter.files?.({ name: projectName(manifest, cwd) }),
  };
  for (const [path, contents] of Object.entries(files)) {
    const file = resolve(output, path);
    if (relative(output, file).startsWith(".."))
      throw new Error(`${adapter.name} wrote outside its directory: ${path}`);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, contents);
  }
  return { directory: output };
}

export function deploymentEndpoint(
  adapter: Pick<HostedAdapter, "urlPatterns">,
  output: string,
) {
  const text = stripVTControlCharacters(output);
  for (const pattern of adapter.urlPatterns) {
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
  return undefined;
}

export function deploymentHint(adapter: Pick<HostedAdapter, "urlHint">) {
  return `Could not find a deployment URL. Use ${adapter.urlHint} and append /interactions.`;
}
