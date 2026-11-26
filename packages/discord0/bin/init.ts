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

import { Discord0Error } from "../src/errors";

export const adapters = [
  "cloudflare",
  "vercel",
  "netlify",
  "aws",
  "node",
  "bun",
] as const;
export type AdapterName = (typeof adapters)[number];

const packageDirectory = fileURLToPath(new URL("../", import.meta.url));
const templateDirectory = join(packageDirectory, "template");
const configFile = "discord0.config.ts";
const dotfiles = new Set(["_gitignore", "_yarnrc.yml"]);

function inside(parent: string, child: string) {
  const path = relative(parent, child);
  return (
    !path ||
    (!isAbsolute(path) && path !== ".." && !path.startsWith(`..${sep}`))
  );
}

/** The adapter's directory when it sits next to this package, as in this checkout. */
async function localAdapter(adapter: AdapterName) {
  const directory = join(packageDirectory, "..", `adapter-${adapter}`);
  try {
    const manifest = JSON.parse(
      await readFile(join(directory, "package.json"), "utf8"),
    );
    return manifest.name === `@discord0/adapter-${adapter}`
      ? directory
      : undefined;
  } catch {
    return undefined;
  }
}

/** `file:` paths into this checkout, or the published version range. */
async function dependencies(destination: string, adapter: AdapterName) {
  const framework = JSON.parse(
    await readFile(join(packageDirectory, "package.json"), "utf8"),
  );
  const local = (directory: string) =>
    `file:${relative(destination, directory).split(sep).join("/") || "."}`;
  const adapterDirectory = await localAdapter(adapter);
  // Adapters are versioned with the framework.
  return adapterDirectory
    ? { discord0: local(packageDirectory), adapter: local(adapterDirectory) }
    : { discord0: `^${framework.version}`, adapter: `^${framework.version}` };
}

/** Copy the starter into a new or empty directory without installing anything. */
export async function init(
  directory: string,
  adapter: AdapterName = "cloudflare",
) {
  if (!adapters.includes(adapter))
    throw new Discord0Error("INIT_FAILED", `Unknown adapter: ${adapter}`, {
      fix: `Choose ${adapters.join(", ")}.`,
    });
  const destination = resolve(directory);
  if (inside(templateDirectory, destination))
    throw new Discord0Error(
      "INIT_FAILED",
      "Choose a directory outside the template.",
    );

  let exists = false;
  try {
    const target = await lstat(destination);
    exists = true;
    if (!target.isDirectory() || target.isSymbolicLink())
      throw new Discord0Error(
        "INIT_FAILED",
        `Target is not a regular directory: ${destination}`,
      );
    if ((await readdir(destination)).length)
      throw new Discord0Error(
        "INIT_FAILED",
        `Directory is not empty: ${destination}`,
      );
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT"))
      throw error;
  }

  const entries = await readdir(templateDirectory);
  const manifest = JSON.parse(
    await readFile(join(templateDirectory, "package.json"), "utf8"),
  );
  manifest.name =
    basename(destination)
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 214) || "discord0-app";
  if (manifest.name === "discord0") manifest.name = "discord0-app";
  const versions = await dependencies(destination, adapter);
  manifest.dependencies.discord0 = versions.discord0;
  manifest.devDependencies[`@discord0/adapter-${adapter}`] = versions.adapter;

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
  const config = await readFile(join(templateDirectory, configFile), "utf8");
  await writeFile(
    join(destination, configFile),
    config.replace(
      '"@discord0/adapter-cloudflare"',
      JSON.stringify(`@discord0/adapter-${adapter}`),
    ),
    { flag: "wx" },
  );
  for (const entry of entries) {
    if (entry === "package.json" || entry === configFile) continue;
    // Packing drops or applies some dotfiles, so the template stores them as _name.
    const name = dotfiles.has(entry) ? `.${entry.slice(1)}` : entry;
    await cp(join(templateDirectory, entry), join(destination, name), {
      recursive: true,
      force: false,
      errorOnExist: true,
    });
  }
  return destination;
}
