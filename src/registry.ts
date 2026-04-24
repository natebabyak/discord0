import type { CommandInteractionContext } from "./interactions";
import type { CommandOptionsShape, SlashCommand } from "./commands";

/**
 * Runtime module shape that pairs a command definition with its handler.
 */
export interface CommandModule<
  TOptions extends CommandOptionsShape = CommandOptionsShape,
> {
  readonly command: SlashCommand<string, TOptions>;
  readonly run: (
    ctx: CommandInteractionContext<TOptions>,
  ) => Promise<void> | void;
}

/**
 * Erased `CommandModule` helper alias used by internals.
 */
export type AnyCommandModule = CommandModule<any>;

/**
 * Slash command instance that has a registered `.handle(...)` callback.
 */
export type CommandWithHandler = SlashCommand<string, any> & {
  getHandler(): ((ctx: unknown) => Promise<void> | void) | undefined;
};

/**
 * Accepted command registration input shape.
 */
export type CommandInput = AnyCommandModule | CommandWithHandler;

/**
 * Creates a command module object from a slash command and run handler.
 */
export function defineCommand<const TOptions extends CommandOptionsShape>(
  command: SlashCommand<string, TOptions>,
  run: (ctx: CommandInteractionContext<TOptions>) => Promise<void> | void,
): CommandModule<TOptions> {
  return { command, run };
}

/**
 * Supported export names when loading command files dynamically.
 */
export interface CommandExportsShape {
  default?: CommandInput | CommandInput[];
  commands?: CommandInput | CommandInput[];
  [key: string]: unknown;
}

/**
 * Normalizes command exports into a flat list of supported command inputs.
 * Accepts either SlashCommand instances with handlers or { command, run } objects.
 */
export function normalizeCommandModules(
  value: unknown,
  source: string,
): CommandInput[] {
  if (!value) return [];

  const values = Array.isArray(value) ? value : [value];
  const modules: CommandInput[] = [];

  for (const entry of values) {
    if (
      typeof entry === "object" &&
      entry !== null &&
      "command" in entry &&
      "run" in entry
    ) {
      modules.push(entry as AnyCommandModule);
      continue;
    }

    if (
      typeof entry === "object" &&
      entry !== null &&
      "toJSON" in entry &&
      "getHandler" in entry
    ) {
      modules.push(entry as CommandWithHandler);
      continue;
    }

    throw new Error(
      `Invalid command module in "${source}". Expected a SlashCommand with .handle() or { command, run }.`,
    );
  }

  return modules;
}
