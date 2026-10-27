import { readdir, stat } from "node:fs/promises";
import { extname, join, resolve } from "node:path";

export async function discoverCommandFiles(source: string): Promise<string[]> {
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
