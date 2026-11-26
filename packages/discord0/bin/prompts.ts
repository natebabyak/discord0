import type { SyncScope } from "../src/config";
import type { TaskData } from "../src/tasks/types";
import { type AdapterName, adapters } from "./init";

export type CommandName = "init" | "dev" | "sync" | "deploy" | "task" | "test";

export interface InteractiveOptions {
  yes?: boolean;
  noInteractive?: boolean;
  env?: Record<string, string | undefined>;
  stdin?: { isTTY?: boolean };
  stdout?: { isTTY?: boolean };
}

/** Thrown when the user cancels an interactive prompt (Ctrl+C or Escape). */
export class PromptCancelledError extends Error {
  override name = "PromptCancelledError";

  constructor() {
    super("Cancelled.");
  }
}

/** True when `CI` is set to a truthy value (not empty, `"0"`, or `"false"`). */
export function isCI(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const value = env.CI?.trim().toLowerCase();
  return Boolean(value && value !== "0" && value !== "false");
}

/**
 * True when the CLI may prompt interactively: stdin and stdout are both TTYs,
 * `CI` is unset or falsy, and neither `--yes` (`-y`) nor `--no-interactive`
 * was passed. Works on all platforms, including Windows.
 */
export function canPrompt({
  yes = false,
  noInteractive = false,
  env = process.env,
  stdin = process.stdin,
  stdout = process.stdout,
}: InteractiveOptions = {}): boolean {
  if (yes || noInteractive) return false;
  if (isCI(env)) return false;
  return Boolean(stdin.isTTY && stdout.isTTY);
}

async function loadClack() {
  return await import("@clack/prompts");
}

function unwrap<T>(
  clack: Pick<typeof import("@clack/prompts"), "isCancel" | "cancel">,
  value: T,
): Exclude<T, symbol> {
  if (clack.isCancel(value)) {
    clack.cancel("Cancelled.");
    throw new PromptCancelledError();
  }
  return value as Exclude<T, symbol>;
}

const adapterLabels: Record<AdapterName, { label: string; hint?: string }> = {
  cloudflare: { label: "Cloudflare Workers" },
  vercel: { label: "Vercel Functions" },
  netlify: { label: "Netlify Functions" },
  aws: { label: "AWS Lambda" },
  node: { label: "Node.js", hint: "self-hosted" },
  bun: { label: "Bun", hint: "self-hosted" },
};

const guildPattern = /^\d{17,20}$/;

export async function promptCommand(): Promise<CommandName> {
  const clack = await loadClack();
  return unwrap(
    clack,
    await clack.select<CommandName>({
      message: "Choose a command",
      options: [
        { value: "init", label: "init", hint: "Create a project" },
        { value: "dev", label: "dev", hint: "Serve locally with hot reload" },
        {
          value: "sync",
          label: "sync",
          hint: "Register commands with Discord",
        },
        {
          value: "deploy",
          label: "deploy",
          hint: "Bundle, upload, and sync commands",
        },
        { value: "task", label: "task", hint: "Run a scheduled task now" },
        { value: "test", label: "test", hint: "Run tests" },
      ],
    }),
  );
}

export async function promptDirectory(defaultDirectory = "."): Promise<string> {
  const clack = await loadClack();
  const value = unwrap(
    clack,
    await clack.text({
      message: "Project directory",
      placeholder: defaultDirectory,
      defaultValue: defaultDirectory,
      validate(input) {
        if (input !== undefined && input.length > 0 && !input.trim())
          return "Enter a directory path.";
      },
    }),
  );
  return value.trim() || defaultDirectory;
}

export async function promptAdapter({
  message = "Host adapter",
  initialValue = "cloudflare",
  showDefaultHint = false,
}: {
  message?: string;
  initialValue?: AdapterName;
  showDefaultHint?: boolean;
} = {}): Promise<AdapterName> {
  const clack = await loadClack();
  return unwrap(
    clack,
    await clack.select<AdapterName>({
      message,
      initialValue,
      options: adapters.map((value) => ({
        value,
        label: adapterLabels[value].label,
        hint:
          showDefaultHint && value === initialValue
            ? "default"
            : adapterLabels[value].hint,
      })),
    }),
  );
}

export async function promptSyncScope(
  configuredGuild?: string,
): Promise<SyncScope> {
  const clack = await loadClack();
  return unwrap(
    clack,
    await clack.select<SyncScope>({
      message: "Sync scope",
      initialValue: "global",
      options: [
        { value: "global", label: "Global", hint: "every server (default)" },
        {
          value: "guild",
          label: "Guild",
          hint: configuredGuild
            ? `test server (${configuredGuild})`
            : "one test server",
        },
      ],
    }),
  );
}

export async function promptGuildId(): Promise<string> {
  const clack = await loadClack();
  return unwrap(
    clack,
    await clack.text({
      message: "Discord server (guild) ID",
      placeholder: "123456789012345678",
      validate(input) {
        if (!input || !guildPattern.test(input.trim()))
          return "Enter a Discord server ID (17–20 digits).";
      },
    }),
  ).trim();
}

export async function promptTaskName(
  tasks: readonly TaskData[],
): Promise<string> {
  const clack = await loadClack();
  return unwrap(
    clack,
    await clack.select<string>({
      message: "Scheduled task to run",
      options: tasks.map((task) => ({
        value: task.name,
        label: task.name,
        hint: `${task.expression} (${task.timezone})`,
      })),
    }),
  );
}
