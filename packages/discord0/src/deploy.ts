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
import { stripVTControlCharacters } from "node:util";

/**
 * The contract between `discord0 deploy <name>` and an adapter package.
 * `@discord0/adapter-<name>/deploy` exports one of these as `target`; the
 * package root exports `<name>(app) => providerHandler`.
 */
export interface DeployTarget {
  /** Provider name shown in CLI output, and the adapter function's export name. */
  name: string;
  /** Bun.build target for the bundled function. */
  platform: "browser" | "node";
  /** Bundle path inside the deployment directory, such as `worker.mjs`. */
  output: string;
  /** Modules the provider installs instead of bundling. */
  external?: string[];
  /** Extra source appended to the generated entry module; `handler` is the adapted app. */
  entry?: string;
  /** Provider config files, keyed by path inside the deployment directory. */
  files(project: { name: string }): Record<string, string>;
  /** Arguments after `bun x` that upload the deployment directory. */
  command(options: { prod: boolean }): string[];
  /** Regular expressions, tried in order, whose first group or match is the host URL. */
  urlPatterns: string[];
  /** Where to find the URL when the CLI output has none. */
  urlHint: string;
}

export interface ResolvedAdapter {
  /** Absolute path of the runtime adapter module. */
  module: string;
  target: DeployTarget;
}

/** Find @discord0/adapter-<name> in the project, so each provider is its own install. */
export async function resolveAdapter(
  name: string,
  cwd: string,
): Promise<ResolvedAdapter> {
  const specifier = `@discord0/adapter-${name}`;
  let module: string;
  let deploy: string;
  try {
    module = Bun.resolveSync(specifier, cwd);
  } catch {
    throw new Error(
      `Could not find ${specifier}. Install it with: bun add -d ${specifier}`,
    );
  }
  try {
    deploy = Bun.resolveSync(`${specifier}/deploy`, cwd);
  } catch {
    // Self-hosted adapters such as node and bun have nothing to upload.
    throw new Error(
      `${specifier} has no deploy target. Run it on your own server; see its README.`,
    );
  }
  const target: DeployTarget | undefined = (await import(deploy)).target;
  if (!target || typeof target.files !== "function")
    throw new Error(`${specifier}/deploy must export a DeployTarget as target`);
  if (!/^[A-Za-z_$][\w$]*$/.test(target.name))
    throw new Error(
      `${specifier}/deploy has an invalid target name: ${target.name}`,
    );
  return { module, target };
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
  adapter: ResolvedAdapter,
  entry: string,
  cwd = process.cwd(),
) {
  const { target } = adapter;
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
  const output = join(generated, target.name);
  const importPath = (path: string) =>
    JSON.stringify(path.replaceAll("\\", "/"));
  const wrapper = [
    `import app from ${importPath(source)};`,
    `import { ${target.name} as adapter } from ${importPath(adapter.module)};`,
    `if (!app || typeof app.fetch !== "function") throw new Error("The entry point must export default an app with fetch(request, execution)");`,
    `const handler = adapter(app);`,
    `export default handler;`,
    target.entry ?? "",
  ].join("\n");
  const built = await Bun.build({
    throw: false,
    entrypoints: ["discord0:deployment"],
    target: target.platform,
    format: "esm",
    env: "disable",
    external: target.external ?? [],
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
    [target.output]: await built.outputs[0]!.text(),
    ...target.files({ name: projectName(manifest, cwd) }),
  };
  for (const [path, contents] of Object.entries(files)) {
    const file = resolve(output, path);
    if (relative(output, file).startsWith(".."))
      throw new Error(`${target.name} wrote outside its directory: ${path}`);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, contents);
  }
  return { directory: output };
}

export function deploymentEndpoint(target: DeployTarget, output: string) {
  const text = stripVTControlCharacters(output);
  for (const pattern of target.urlPatterns) {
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

export function deploymentHint(target: DeployTarget) {
  return `Could not find a deployment URL. Use ${target.urlHint} and append /interactions.`;
}
