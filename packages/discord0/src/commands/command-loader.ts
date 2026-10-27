import { readdir, stat } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import type { CommandDefinition } from "./types";

export function createCommandLoader(
  register: (command: CommandDefinition) => void,
) {
  const loadedFiles = new Set<string>();
  return async (source: string): Promise<readonly CommandDefinition[]> => {
    const loaded: CommandDefinition[] = [];
    for (const file of await discoverCommandFiles(source)) {
      if (loadedFiles.has(file)) continue;
      const module: Record<string, unknown> = await import(
        pathToFileURL(file).href
      );
      const exports = new Set(Object.values(module).flat());
      for (const value of exports) {
        if (isCommand(value)) {
          register(value);
          loaded.push(value);
        }
      }
      loadedFiles.add(file);
    }
    return loaded;
  };
}

async function discoverCommandFiles(source: string): Promise<string[]> {
  const files: string[] = [];
  if (/[*?{}\[\]]/.test(source)) {
    for await (const file of new Bun.Glob(source).scan({
      absolute: true,
      onlyFiles: true,
    }))
      files.push(file);
  } else {
    const walk = async (path: string): Promise<void> => {
      if ((await stat(path)).isFile()) {
        files.push(path);
        return;
      }
      for (const entry of await readdir(path, { withFileTypes: true })) {
        if (entry.name.startsWith(".") || entry.name === "node_modules")
          continue;
        if (entry.isDirectory() || entry.isFile())
          await walk(join(path, entry.name));
      }
    };
    await walk(resolve(source));
  }
  return files
    .sort()
    .filter(
      (file) =>
        /\.(?:[cm]?[jt]s)$/.test(extname(file)) &&
        !/\.(?:test|spec|d)\.[cm]?[jt]s$/.test(file),
    );
}

function isCommand(value: unknown): value is CommandDefinition {
  return (
    typeof value === "object" &&
    value !== null &&
    "kind" in value &&
    value.kind === "command" &&
    "execute" in value &&
    typeof value.execute === "function" &&
    "data" in value &&
    typeof value.data === "object" &&
    value.data !== null
  );
}
