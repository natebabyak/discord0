import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { discoverCommandFiles } from "./discover-command-files";
import { isCommand } from "./is-command";
import type { CommandDefinition } from "./types";

/** Discovers and imports command modules once per loader. */
export class CommandLoader {
  readonly #loaded = new Set<string>();
  async load(
    source: string,
    register: (command: CommandDefinition) => void,
  ): Promise<readonly CommandDefinition[]> {
    const loaded: CommandDefinition[] = [];
    for (const file of await discoverCommandFiles(source)) {
      const absolute = resolve(file);
      if (this.#loaded.has(absolute)) continue;
      const module: Record<string, unknown> = await import(
        pathToFileURL(absolute).href
      );
      const exports = new Set<unknown>(
        Object.values(module).flatMap((value) =>
          Array.isArray(value) ? value : [value],
        ),
      );
      for (const value of exports)
        if (isCommand(value)) {
          register(value);
          loaded.push(value);
        }
      this.#loaded.add(absolute);
    }
    return loaded;
  }
}
