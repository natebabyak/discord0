import { existsSync } from "node:fs";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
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

import { Discord0Error, errorDocsUrl } from "./errors";
import type { EventsData } from "./events/types";
import { isAbsolutePath } from "./http/path";
import { addDevCommand } from "./package-manager";
import type { TaskData } from "./tasks/types";
import type { WebhookData } from "./webhooks/types";

/**
 * Project metadata passed to an adapter's `files()` and `entry()` hooks during
 * `discord0 deploy`.
 *
 * @see [Deploy](https://discord0.babyak.dev/start/deploy/)
 */
export interface DeploymentProject {
  /** Path registered for signed Discord interactions. */
  interactionsPath: string;
  /** The package name, made safe for host project names. */
  name: string;
  /** The app's scheduled tasks, already checked against the adapter's `tasks`. */
  tasks: readonly TaskData[];
  /**
   * The paths the host must send to the app besides the interactions path: each
   * webhook route, and the events endpoint when the app handles webhook events.
   */
  webhooks: readonly WebhookData[];
}

/**
 * Describes how a deployment adapter runs `app.task()` schedules.
 *
 * @see [How each host runs tasks](https://discord0.babyak.dev/guides/scheduled-tasks/#how-each-host-runs-tasks)
 */
export interface AdapterTasks {
  /** Whether the host honors each task's IANA time zone; otherwise it runs schedules in UTC. */
  timezones: boolean;
  /** Caveats printed after a build with tasks, such as plan limits. */
  notes?(tasks: readonly TaskData[]): string[];
}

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
  /**
   * Extra source appended to the generated entry module, or a function of the
   * project that returns it. In scope: `app`, `handler` (the adapted app), and
   * `runtime` (the runtime module's exports).
   */
  entry?: string | ((project: DeploymentProject) => string);
  /** Host config files, keyed by path inside the build directory. */
  files?(project: DeploymentProject): Record<string, string>;
  /** Set when the adapter schedules `app.task()` handlers; deploy rejects tasks otherwise. */
  tasks?: AdapterTasks;
}

/**
 * Adapter whose build `discord0 deploy` uploads using a provider CLI
 * (Cloudflare, Vercel, Netlify, AWS).
 *
 * @see [Switching adapters](https://discord0.babyak.dev/guides/switching-adapters/)
 */
export interface HostedAdapter extends AdapterBase {
  /**
   * The provider CLI and its arguments that upload the build directory.
   * `discord0 deploy` runs them with `bun x` from that directory.
   */
  command(options: { prod: boolean }): string[];
  /** Regular expressions, tried in order, whose first group or match is the host URL. */
  urlPatterns: string[];
  /** Where to find the URL when the CLI output has none. */
  urlHint: string;
}

/**
 * Adapter whose build is a standalone server you run yourself (Node.js, Bun).
 *
 * @see [Switching adapters](https://discord0.babyak.dev/guides/switching-adapters/)
 */
export interface SelfHostedAdapter extends AdapterBase {
  /** The command, run in the build directory, that starts the server. */
  start: string[];
}

/**
 * Deployment adapter returned by an `@discord0/adapter-*` package's default
 * export and configured as `adapter` in `discord0.config.ts`.
 *
 * @example
 * ```ts
 * import adapter from "@discord0/adapter-cloudflare";
 * import { defineConfig } from "discord0";
 *
 * export default defineConfig({ adapter: adapter() });
 * ```
 *
 * @see [Switching adapters](https://discord0.babyak.dev/guides/switching-adapters/)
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
    (adapter.tasks === undefined ||
      (typeof adapter.tasks === "object" &&
        typeof adapter.tasks?.timezones === "boolean")) &&
    (Array.isArray(adapter.start) || typeof adapter.command === "function");
  if (!valid)
    throw new Discord0Error(
      "INVALID_ADAPTER",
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
    throw new Discord0Error(
      "ADAPTER_NOT_FOUND",
      `Could not find ${specifier} in ${cwd}`,
      { fix: `Install it with: ${addDevCommand(specifier)}` },
    );
  }
  const create: unknown = (await import(path)).default;
  if (typeof create !== "function")
    throw new Discord0Error(
      "INVALID_ADAPTER",
      `${specifier} must export default an adapter function`,
    );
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

const utc = new Set(["UTC", "Etc/UTC"]);

/** Lists, inside the build directory, the files the last build generated. */
const generatedFilesRecord = ".discord0-files.json";

/** What deploy reads from the app: its schedules, webhook routes, and events endpoint. */
export interface AppData {
  interactionsPath: string;
  tasks: TaskData[];
  webhooks: WebhookData[];
  events?: EventsData;
}

/**
 * Reads the app's endpoint paths and scheduled tasks in a child process
 * with the project's environment files.
 */
export async function readAppData(
  entry: string,
  cwd = process.cwd(),
): Promise<AppData> {
  const envFiles = [".env", ".env.local"]
    .map((name) => join(cwd, name))
    .filter((path) => existsSync(path));
  const child = Bun.spawn(
    [
      process.execPath,
      "--no-env-file",
      ...envFiles.map((path) => `--env-file=${path}`),
      fileURLToPath(new URL("../bin/dev.ts", import.meta.url)),
      "app",
      resolve(cwd, entry),
      cwd,
    ],
    { cwd, stdout: "pipe", stderr: "pipe" },
  );
  const [exitCode, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  // The app may log while it loads; the result is the last marked line.
  const line = stdout
    .split("\n")
    .findLast((text) => text.startsWith(appMarker));
  if (exitCode !== 0 || !line)
    throw new Discord0Error(
      "APP_LOAD_FAILED",
      `Could not read deployment metadata from ${entry}:\n${(
        stderr.trim() || stdout.trim()
      )
        .split("\n")
        .map((text) => `    ${text}`)
        .join("\n")}`,
    );
  const {
    interactionsPath = "/interactions",
    tasks,
    webhooks,
    events,
  }: {
    interactionsPath?: unknown;
    tasks?: unknown;
    webhooks?: unknown;
    events?: unknown;
  } = JSON.parse(line.slice(appMarker.length));
  if (
    !Array.isArray(tasks) ||
    !tasks.every(
      (task) =>
        typeof task?.name === "string" &&
        typeof task.expression === "string" &&
        typeof task.timezone === "string",
    )
  )
    throw new Discord0Error(
      "INVALID_ENTRY",
      `The app's tasks in ${entry} are not task data`,
    );
  if (
    !Array.isArray(webhooks) ||
    !webhooks.every(
      (webhook) =>
        typeof webhook?.path === "string" &&
        webhook.path.startsWith("/") &&
        Array.isArray(webhook.methods),
    )
  )
    throw new Discord0Error(
      "INVALID_ENTRY",
      `The app's webhooks in ${entry} are not webhook data`,
    );
  const eventsData = events as Partial<EventsData> | null | undefined;
  if (
    eventsData != null &&
    !(
      typeof eventsData.path === "string" &&
      eventsData.path.startsWith("/") &&
      Array.isArray(eventsData.types) &&
      eventsData.types.every((type) => typeof type === "string")
    )
  )
    throw new Discord0Error(
      "INVALID_ENTRY",
      `The app's events in ${entry} are not events data`,
    );
  if (typeof interactionsPath !== "string" || !isAbsolutePath(interactionsPath))
    throw new Discord0Error(
      "INVALID_ENTRY",
      `The app's interactionsPath in ${entry} is not an absolute URL path`,
    );
  return {
    interactionsPath,
    tasks,
    webhooks,
    events: (eventsData as EventsData) ?? undefined,
  };
}

/** Prefix of the deployment metadata line printed by `bin/dev.ts app`. */
export const appMarker = "discord0:app ";

/** Throws when the adapter cannot run these tasks as scheduled. */
function checkTasks(adapter: Adapter, tasks: readonly TaskData[]) {
  if (!tasks.length) return;
  if (!adapter.tasks)
    throw new Discord0Error(
      "TASKS_UNSUPPORTED",
      `The ${adapter.name} adapter cannot run scheduled tasks (${tasks.map((task) => task.name).join(", ")})`,
    );
  if (adapter.tasks.timezones) return;
  for (const task of tasks)
    if (!utc.has(task.timezone))
      throw new Discord0Error(
        "TASKS_UNSUPPORTED",
        `Task ${task.name} runs in ${task.timezone}, but ${adapter.name} schedules in UTC only`,
        {
          fix: "Write its expression in UTC and drop timezone (a fixed offset drifts an hour across daylight saving time), or deploy with an adapter that honors time zones: aws, node, or bun.",
        },
      );
}

/**
 * Bundles an app entry point and writes the host config files for `adapter`
 * into `.discord0/<adapter.name>` under `cwd` (default: `process.cwd()`).
 * `discord0 deploy` calls it, and it runs only on Bun. It resolves to the
 * build `directory`, the app's `tasks`, `webhooks`, and `events`, and the
 * adapter's `notes`.
 *
 * It rejects with `INVALID_ENTRY` when the entry point isn't a file,
 * `APP_LOAD_FAILED` when the app fails to load,
 * `TASKS_UNSUPPORTED` when the adapter can't run the app's tasks, and
 * `BUILD_FAILED` when bundling fails.
 *
 * @example
 * ```ts
 * import adapter from "@discord0/adapter-cloudflare";
 * import { buildDeployment } from "discord0";
 *
 * const result = await buildDeployment(adapter(), "src/index.ts");
 * ```
 *
 * @see [Deploy](https://discord0.babyak.dev/start/deploy/)
 */
export async function buildDeployment(
  adapter: Adapter,
  entry: string,
  cwd = process.cwd(),
) {
  const source = resolve(cwd, entry);
  if (!(await stat(source)).isFile())
    throw new Discord0Error(
      "INVALID_ENTRY",
      `Entry point is not a file: ${source}`,
    );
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
    throw new Discord0Error(
      "BUILD_FAILED",
      "Choose an entry point outside .discord0 (generated deployment files)",
    );
  const output = join(generated, adapter.name);
  const { interactionsPath, tasks, webhooks, events } = await readAppData(
    entry,
    cwd,
  );
  checkTasks(adapter, tasks);
  const project: DeploymentProject = {
    name: projectName(manifest, cwd),
    interactionsPath,
    tasks,
    // Adapters route the events endpoint like any other extra path.
    webhooks: events
      ? [...webhooks, { path: events.path, methods: ["POST"] }]
      : webhooks,
  };
  const importPath = (path: string) =>
    JSON.stringify(path.replaceAll("\\", "/"));
  const { module } = adapter.runtime;
  const runtime = module.startsWith("file:") ? fileURLToPath(module) : module;
  const wrapper = [
    `import app from ${importPath(source)};`,
    `import * as runtime from ${importPath(runtime)};`,
    `if (!app || typeof app.fetch !== "function") throw new Error("[INVALID_ENTRY] The entry point must export default an app with fetch(request, execution)\\n  Fix: End the entry point with export default app, where app = new Discord().\\n  Docs: ${errorDocsUrl("INVALID_ENTRY")}");`,
    `const handler = runtime.${adapter.runtime.export}(app);`,
    `export default handler;`,
    (typeof adapter.entry === "function"
      ? adapter.entry(project)
      : adapter.entry) ?? "",
  ].join("\n");
  const built = await Bun.build({
    throw: false,
    entrypoints: ["discord0:deployment"],
    target: adapter.platform,
    format: "esm",
    env: "disable",
    minify: true,
    // Linked map stays next to the bundle for local stack traces; adapters
    // that upload a whole directory exclude `*.map` so hosts do not serve it.
    sourcemap: "linked",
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
    throw new Discord0Error(
      "BUILD_FAILED",
      `Deployment build failed:\n${built.logs.map((log) => `    ${String(log)}`).join("\n")}`,
      { cause: new AggregateError(built.logs, "Deployment build failed") },
    );
  const script = built.outputs.find((file) => file.kind === "entry-point");
  const map = built.outputs.find((file) => file.kind === "sourcemap");
  if (
    !script ||
    built.outputs.some(
      (file) => file.kind !== "entry-point" && file.kind !== "sourcemap",
    )
  )
    throw new Discord0Error(
      "BUILD_FAILED",
      `Deployment requires a single JavaScript bundle; asset imports are not supported (got ${built.outputs
        .filter(
          (file) => file.kind !== "entry-point" && file.kind !== "sourcemap",
        )
        .map((file) => basename(file.path))
        .join(", ")})`,
    );
  // Bun names the virtual entry `discord0:deployment.js`; point the map at the
  // real output filename so linked maps resolve next to the written file.
  const mapFile = `${adapter.output}.map`;
  const mapName = basename(mapFile);
  let bundle = await script.text();
  if (map)
    bundle = bundle.replace(
      /\/\/# sourceMappingURL=.*$/m,
      `//# sourceMappingURL=${mapName}`,
    );
  const files = {
    [adapter.output]: bundle,
    ...(map ? { [mapFile]: await map.text() } : {}),
    ...adapter.files?.(project),
  };
  const contained = (path: string) => {
    const file = resolve(output, path);
    const inside = relative(output, file);
    return inside && !inside.startsWith("..") && !isAbsolute(inside)
      ? file
      : undefined;
  };
  for (const path of Object.keys(files))
    if (!contained(path))
      throw new Discord0Error(
        "ADAPTER_FAILED",
        `${adapter.name} wrote outside its directory: ${path}`,
      );
  for (const [path, contents] of Object.entries(files)) {
    const file = contained(path)!;
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, contents);
  }
  // Remove files an earlier build generated and this one didn't, such as a
  // deleted task's scheduled function, so the host stops running them.
  const record = join(output, generatedFilesRecord);
  const previous: unknown = await Bun.file(record)
    .json()
    .catch(() => []);
  if (Array.isArray(previous))
    for (const path of previous)
      if (typeof path === "string" && !(path in files)) {
        const file = contained(path);
        if (file) await rm(file, { force: true });
      }
  await writeFile(record, `${JSON.stringify(Object.keys(files))}\n`);
  const notes = tasks.length ? (adapter.tasks?.notes?.(tasks) ?? []) : [];
  return {
    directory: output,
    interactionsPath,
    tasks,
    webhooks,
    events,
    notes,
  };
}

/**
 * Finds the deployed interactions endpoint in a provider CLI's output. It
 * returns the configured path on the origin of the first HTTPS URL that
 * `adapter.urlPatterns` matches, or `undefined` when none does.
 *
 * @see [Deploy](https://discord0.babyak.dev/start/deploy/)
 */
export function deploymentEndpoint(
  adapter: Pick<HostedAdapter, "urlPatterns">,
  output: string,
  interactionsPath = "/interactions",
) {
  if (!isAbsolutePath(interactionsPath)) return undefined;
  const text = stripVTControlCharacters(output);
  for (const pattern of adapter.urlPatterns) {
    const match = new RegExp(pattern, "im").exec(text);
    if (!match) continue;
    try {
      const url = new URL(match[1] ?? match[0]);
      if (url.protocol === "https:" && !url.username && !url.password)
        return new URL(interactionsPath, url.origin).href;
    } catch {
      // Provider output is untrusted; use the hint if its URL is malformed.
    }
  }
  return undefined;
}

/** The URL of each webhook route, next to the interactions endpoint. */
export function webhookEndpoints(
  endpoint: string,
  webhooks: readonly WebhookData[],
) {
  return webhooks.map((webhook) => new URL(webhook.path, endpoint).href);
}

/** The Webhook Events URL, next to the interactions endpoint. */
export function eventsEndpoint(endpoint: string, events: EventsData) {
  return new URL(events.path, endpoint).href;
}

/**
 * Returns a human-readable hint explaining where to find the deployed endpoint
 * URL when {@link deploymentEndpoint} cannot parse it from CLI output.
 *
 * @see [Deploy](https://discord0.babyak.dev/start/deploy/)
 */
export function deploymentHint(
  adapter: Pick<HostedAdapter, "urlHint">,
  interactionsPath = "/interactions",
) {
  return `Could not find a deployment URL. Use ${adapter.urlHint} and append ${interactionsPath}.`;
}
