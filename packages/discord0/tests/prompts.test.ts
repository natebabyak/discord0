import { afterEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { deploy, parseDeployArgs } from "../bin/deploy";
import { canPrompt, isCI, PromptCancelledError } from "../bin/prompts";
import { sync } from "../bin/sync";

const packageDirectory = fileURLToPath(new URL("../", import.meta.url));
const cli = join(packageDirectory, "bin", "cli.ts");
const discordEntry = fileURLToPath(new URL("../src/index.ts", import.meta.url));
const temporaryDirectories: string[] = [];

async function temporaryDirectory() {
  const directory = await mkdtemp(join(tmpdir(), "discord0-prompts-"));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(async () => {
  for (const directory of temporaryDirectories.splice(0)) {
    const absolute = resolve(directory);
    if (
      dirname(absolute) !== resolve(tmpdir()) ||
      !basename(absolute).startsWith("discord0-prompts-")
    )
      throw new Error(`Unexpected cleanup target: ${absolute}`);
    await rm(absolute, { recursive: true, force: true });
  }
});

/** Runs the CLI inside a real PTY, feeding scripted responses as prompts appear. */
async function runInTerminal(
  cwd: string,
  args: string[],
  steps: { waitFor: string | RegExp; send: string }[] = [],
  envOverrides: Record<string, string | undefined> = {},
) {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries({
    ...process.env,
    CI: undefined,
    ...envOverrides,
  })) {
    if (value !== undefined) env[key] = value;
  }

  let output = "";
  let stepIndex = 0;
  let lastMatchedOffset = 0;

  const tryAdvance = (term: Bun.Terminal) => {
    while (stepIndex < steps.length) {
      const step = steps[stepIndex]!;
      const unseen = output.slice(lastMatchedOffset);
      const matched =
        typeof step.waitFor === "string"
          ? unseen.indexOf(step.waitFor)
          : unseen.search(step.waitFor);
      if (matched < 0) break;
      const advanceBy =
        typeof step.waitFor === "string"
          ? matched + step.waitFor.length
          : matched + (unseen.match(step.waitFor)?.[0].length ?? 1);
      lastMatchedOffset += advanceBy;
      stepIndex++;
      // Give clack a tick to attach its keypress listener after rendering.
      setTimeout(() => term.write(step.send), 20);
    }
  };

  await using terminal = new Bun.Terminal({
    cols: 100,
    rows: 30,
    data(term, chunk) {
      output += new TextDecoder().decode(chunk);
      tryAdvance(term);
    },
  });

  const child = Bun.spawn([process.execPath, cli, ...args], {
    cwd,
    env,
    terminal,
  });
  try {
    const exitCode = await child.exited;
    return { exitCode, output, remainingSteps: steps.length - stepIndex };
  } finally {
    if (child.exitCode === null) child.kill();
  }
}

describe("interactivity detection", () => {
  test("isCI detects truthy CI values and ignores unset/false/0", () => {
    expect(isCI({})).toBe(false);
    expect(isCI({ CI: undefined })).toBe(false);
    expect(isCI({ CI: "" })).toBe(false);
    expect(isCI({ CI: "0" })).toBe(false);
    expect(isCI({ CI: "false" })).toBe(false);
    expect(isCI({ CI: "FALSE" })).toBe(false);
    expect(isCI({ CI: "1" })).toBe(true);
    expect(isCI({ CI: "true" })).toBe(true);
    expect(isCI({ CI: "yes" })).toBe(true);
    expect(isCI({ CI: "github" })).toBe(true);
  });

  test("canPrompt requires both TTYs, CI unset, and no disable flags", () => {
    const tty = { isTTY: true };
    const pipe = { isTTY: false };
    expect(canPrompt({ env: {}, stdin: tty, stdout: tty })).toBe(true);
    expect(canPrompt({ env: {}, stdin: pipe, stdout: tty })).toBe(false);
    expect(canPrompt({ env: {}, stdin: tty, stdout: pipe })).toBe(false);
    expect(canPrompt({ env: {}, stdin: pipe, stdout: pipe })).toBe(false);
    expect(canPrompt({ env: { CI: "true" }, stdin: tty, stdout: tty })).toBe(
      false,
    );
    expect(canPrompt({ env: { CI: "1" }, stdin: tty, stdout: tty })).toBe(
      false,
    );
    expect(canPrompt({ yes: true, env: {}, stdin: tty, stdout: tty })).toBe(
      false,
    );
    expect(
      canPrompt({ noInteractive: true, env: {}, stdin: tty, stdout: tty }),
    ).toBe(false);
  });

  test("prompts module does not exclude Windows", async () => {
    const source = await readFile(
      join(packageDirectory, "bin", "prompts.ts"),
      "utf8",
    );
    expect(source).not.toContain("win32");
    expect(source).not.toContain("process.platform");
  });
});

describe("non-interactive flags and flag parity", () => {
  test("parseDeployArgs accepts --adapter, --yes/-y, and --no-interactive without clobbering -- passthrough", () => {
    expect(
      parseDeployArgs(["--adapter", "vercel", "src/bot.ts", "-y"]),
    ).toMatchObject({
      adapter: "vercel",
      entry: "src/bot.ts",
      yes: true,
      noInteractive: false,
    });
    expect(
      parseDeployArgs(["cloudflare", "--no-interactive", "--", "--yes"]),
    ).toMatchObject({
      adapter: "cloudflare",
      yes: false,
      noInteractive: true,
      providerArgs: ["--yes"],
    });
    expect(() =>
      parseDeployArgs(["--adapter", "vercel", "a.ts", "b.ts"]),
    ).toThrow();
  });

  test("init supports --directory, --yes/-y, and --no-interactive", async () => {
    const cwd = await temporaryDirectory();
    const byFlag = Bun.spawnSync(
      [
        process.execPath,
        cli,
        "init",
        "--directory",
        "flag-app",
        "--adapter",
        "bun",
        "--yes",
      ],
      { cwd, stdout: "pipe", stderr: "pipe" },
    );
    expect(byFlag.exitCode, byFlag.stderr.toString()).toBe(0);
    expect(
      await readFile(join(cwd, "flag-app", "discord0.config.ts"), "utf8"),
    ).toContain("@discord0/adapter-bun");

    const both = Bun.spawnSync(
      [process.execPath, cli, "init", "pos", "--directory", "flag"],
      { cwd, stdout: "pipe", stderr: "pipe" },
    );
    expect(both.exitCode).toBe(1);
    expect(both.stderr.toString()).toContain("Pass at most one directory");

    for (const flag of ["-y", "--yes", "--no-interactive"]) {
      const noCommand = Bun.spawnSync([process.execPath, cli, flag], {
        cwd,
        stdout: "pipe",
        stderr: "pipe",
      });
      expect(noCommand.exitCode).toBe(1);
      expect(noCommand.stderr.toString()).toContain("Choose a command.");
    }
  });

  test("task accepts --name <name> as a flag matching the positional task name", async () => {
    const cwd = await temporaryDirectory();
    await mkdir(join(cwd, "src"));
    await writeFile(
      join(cwd, "src", "index.ts"),
      `import { Discord } from ${JSON.stringify(discordEntry)};
const app = new Discord().task("standup", "0 13 * * 1-5", () => {
  console.log("standup-ran");
});
export default app;
`,
    );
    const result = Bun.spawnSync(
      [process.execPath, cli, "task", "--name", "standup", "--no-interactive"],
      { cwd, stdout: "pipe", stderr: "pipe" },
    );
    expect(result.exitCode, result.stderr.toString()).toBe(0);
    expect(result.stdout.toString()).toContain("standup-ran");
    expect(result.stdout.toString()).toContain("Ran task standup.");
  });
});

describe("programmatic interactive flows (deploy and sync)", () => {
  test("sync prompts for scope and guild when missing, and skips prompts for flags or --yes/--no-interactive", async () => {
    const cwd = await temporaryDirectory();
    const calls: (string | undefined)[] = [];
    const run = async (_entry: string, _cwd: string, guild?: string) => {
      calls.push(guild);
      return 0;
    };

    // Interactive with no flags: prompts for scope, then guild ID when guild is chosen.
    let scopePrompted = 0;
    let guildPrompted = 0;
    expect(
      await sync([], {
        cwd,
        run,
        interactive: true,
        prompts: {
          scope: async () => {
            scopePrompted++;
            return "guild";
          },
          guildId: async () => {
            guildPrompted++;
            return "100000000000000456";
          },
        },
      }),
    ).toBe(0);
    expect(scopePrompted).toBe(1);
    expect(guildPrompted).toBe(1);
    expect(calls).toEqual(["100000000000000456"]);

    // Passing --scope guild skips scope prompt, still prompts for missing guild.
    scopePrompted = 0;
    guildPrompted = 0;
    expect(
      await sync(["--scope", "guild"], {
        cwd,
        run,
        interactive: true,
        prompts: {
          scope: async () => {
            scopePrompted++;
            return "global";
          },
          guildId: async () => {
            guildPrompted++;
            return "100000000000000789";
          },
        },
      }),
    ).toBe(0);
    expect(scopePrompted).toBe(0);
    expect(guildPrompted).toBe(1);

    // Passing --guild skips both prompts.
    scopePrompted = 0;
    guildPrompted = 0;
    expect(
      await sync(["--guild", "100000000000000999"], {
        cwd,
        run,
        interactive: true,
        prompts: {
          scope: async () => {
            scopePrompted++;
            return "global";
          },
          guildId: async () => {
            guildPrompted++;
            return "100000000000000111";
          },
        },
      }),
    ).toBe(0);
    expect(scopePrompted).toBe(0);
    expect(guildPrompted).toBe(0);

    // Passing --yes or --no-interactive uses global default without prompting, even when interactive is true.
    expect(
      await sync(["--yes"], {
        cwd,
        run,
        interactive: true,
        prompts: {
          scope: async () => {
            throw new Error("should not prompt");
          },
        },
      }),
    ).toBe(0);
    expect(
      await sync(["--no-interactive"], {
        cwd,
        run,
        interactive: true,
        prompts: {
          scope: async () => {
            throw new Error("should not prompt");
          },
        },
      }),
    ).toBe(0);
  });

  test("deploy prompts for missing adapter and guild when interactive, and respects cancellation", async () => {
    const cwd = await temporaryDirectory();
    await mkdir(join(cwd, "src"));
    await writeFile(join(cwd, "package.json"), JSON.stringify({ name: "bot" }));
    await writeFile(
      join(cwd, "src", "index.ts"),
      `export default { fetch() { return new Response("ok"); } };`,
    );
    const adapterDir = join(
      cwd,
      "node_modules",
      "@discord0",
      "adapter-cloudflare",
    );
    await mkdir(adapterDir, { recursive: true });
    await writeFile(
      join(adapterDir, "package.json"),
      JSON.stringify({
        name: "@discord0/adapter-cloudflare",
        type: "module",
        exports: { ".": "./index.js" },
      }),
    );
    await writeFile(
      join(adapterDir, "index.js"),
      `export const wrap = (app) => ({ fetch: app.fetch });
export default () => ({
  name: "cloudflare", platform: "browser", output: "worker.mjs",
  runtime: { module: import.meta.url, export: "wrap" },
  files: () => ({}), command: () => ["wrangler", "deploy"],
  urlPatterns: [], urlHint: "dashboard",
});`,
    );

    const synced: (string | undefined)[] = [];
    const log = console.log;
    console.log = () => {};
    try {
      let adapterPrompted = 0;
      let guildPrompted = 0;
      expect(
        await deploy(["--scope", "guild"], {
          cwd,
          interactive: true,
          run: async () => ({ exitCode: 0, output: "" }),
          sync: async (_entry, _cwd, guild) => {
            synced.push(guild);
            return 0;
          },
          prompts: {
            adapter: async () => {
              adapterPrompted++;
              return "cloudflare";
            },
            guildId: async () => {
              guildPrompted++;
              return "100000000000000456";
            },
          },
        }),
      ).toBe(0);
      expect(adapterPrompted).toBe(1);
      expect(guildPrompted).toBe(1);
      expect(synced).toEqual(["100000000000000456"]);

      // Cancelling the prompt rejects with PromptCancelledError.
      await expect(
        deploy([], {
          cwd,
          interactive: true,
          prompts: {
            adapter: async () => {
              throw new PromptCancelledError();
            },
          },
        }),
      ).rejects.toBeInstanceOf(PromptCancelledError);
    } finally {
      console.log = log;
    }
  });
});

describe.skipIf(process.platform === "win32")("interactive TTY prompts", () => {
  test("init prompts for directory and adapter (Cloudflare preselected) when omitted", async () => {
    const cwd = await temporaryDirectory();
    const result = await runInTerminal(
      cwd,
      ["init"],
      [
        // Enter accepts default directory ".", then Down + Enter chooses Vercel.
        { waitFor: "Project directory", send: "\r" },
        { waitFor: "Host adapter", send: "\x1b[B\r" },
      ],
    );
    expect(result.exitCode, result.output).toBe(0);
    expect(result.remainingSteps).toBe(0);
    expect(await readFile(join(cwd, "discord0.config.ts"), "utf8")).toContain(
      "@discord0/adapter-vercel",
    );
  }, 15_000);

  test("init skips directory prompt when given, still prompts for adapter with Cloudflare preselected", async () => {
    const cwd = await temporaryDirectory();
    const result = await runInTerminal(
      cwd,
      ["init", "my-bot"],
      [
        // Press Enter directly on the preselected default (Cloudflare).
        { waitFor: "Host adapter", send: "\r" },
      ],
    );
    expect(result.exitCode, result.output).toBe(0);
    expect(result.remainingSteps).toBe(0);
    expect(result.output).not.toContain("Project directory");
    expect(
      await readFile(join(cwd, "my-bot", "discord0.config.ts"), "utf8"),
    ).toContain("@discord0/adapter-cloudflare");
  }, 15_000);

  test("init skips adapter prompt when --adapter is given, still prompts for directory", async () => {
    const cwd = await temporaryDirectory();
    const result = await runInTerminal(
      cwd,
      ["init", "--adapter", "netlify"],
      [{ waitFor: "Project directory", send: "from-prompt\r" }],
    );
    expect(result.exitCode, result.output).toBe(0);
    expect(result.remainingSteps).toBe(0);
    expect(result.output).not.toContain("Host adapter");
    expect(
      await readFile(join(cwd, "from-prompt", "discord0.config.ts"), "utf8"),
    ).toContain("@discord0/adapter-netlify");
  }, 15_000);

  test("init never prompts on a TTY with --yes, -y, --no-interactive, or CI set", async () => {
    for (const [label, args, env] of [
      ["--yes", ["init", "a", "--yes"], {}],
      ["-y", ["init", "b", "-y"], {}],
      ["--no-interactive", ["init", "c", "--no-interactive"], {}],
      ["CI=true", ["init", "d"], { CI: "true" }],
      ["CI=1", ["init", "e"], { CI: "1" }],
    ] as const) {
      const cwd = await temporaryDirectory();
      const result = await runInTerminal(cwd, [...args], [], env);
      expect(result.exitCode, `${label}: ${result.output}`).toBe(0);
      expect(result.output, label).not.toContain("Host adapter");
      expect(result.output, label).not.toContain("Project directory");
      expect(
        await readFile(join(cwd, args[1], "discord0.config.ts"), "utf8"),
      ).toContain("@discord0/adapter-cloudflare");
    }
  }, 20_000);

  test("task prompts to pick a registered scheduled task when omitted on a TTY", async () => {
    const cwd = await temporaryDirectory();
    await mkdir(join(cwd, "src"));
    await writeFile(
      join(cwd, "src", "index.ts"),
      `import { Discord } from ${JSON.stringify(discordEntry)};
const app = new Discord()
  .task("standup", "0 13 * * 1-5", () => console.log("ran:standup"))
  .task("digest", "0 9 * * *", () => console.log("ran:digest"));
export default app;
`,
    );
    // Select the second task ("digest") with Down + Enter.
    const result = await runInTerminal(
      cwd,
      ["task"],
      [{ waitFor: "Scheduled task to run", send: "\x1b[B\r" }],
    );
    expect(result.exitCode, result.output).toBe(0);
    expect(result.remainingSteps).toBe(0);
    expect(result.output).toContain("ran:digest");

    // With --no-interactive or CI set on a TTY, task fails without prompting.
    const disabled = await runInTerminal(cwd, ["task", "--no-interactive"]);
    expect(disabled.exitCode).toBe(1);
    expect(disabled.output).not.toContain("Scheduled task to run");
    expect(disabled.output).toContain("Pass a task name");
  }, 15_000);

  test("cancelling a prompt with Ctrl+C exits cleanly without printing usage", async () => {
    const cwd = await temporaryDirectory();
    const result = await runInTerminal(
      cwd,
      [],
      [{ waitFor: "Choose a command", send: "\x03" }],
    );
    expect(result.exitCode, result.output).toBe(130);
    expect(result.output).toContain("Cancelled.");
    expect(result.output).not.toContain("Usage: discord0");
  }, 15_000);

  test("deploy prompts for missing adapter on a TTY, and fails without prompting when --no-interactive or CI is set", async () => {
    const cwd = await temporaryDirectory();
    await mkdir(join(cwd, "src"));
    await writeFile(join(cwd, "package.json"), JSON.stringify({ name: "bot" }));
    await writeFile(
      join(cwd, "src", "index.ts"),
      `export default { fetch() { return new Response("ok"); } };`,
    );
    const adapterDir = join(
      cwd,
      "node_modules",
      "@discord0",
      "adapter-cloudflare",
    );
    await mkdir(adapterDir, { recursive: true });
    await writeFile(
      join(adapterDir, "package.json"),
      JSON.stringify({
        name: "@discord0/adapter-cloudflare",
        type: "module",
        exports: { ".": "./index.js" },
      }),
    );
    await writeFile(
      join(adapterDir, "index.js"),
      `export const wrap = (app) => ({ fetch: app.fetch });
export default () => ({
  name: "cloudflare", platform: "browser", output: "worker.mjs",
  runtime: { module: import.meta.url, export: "wrap" },
  files: () => ({}), command: () => ["wrangler", "deploy"],
  urlPatterns: [], urlHint: "dashboard",
});`,
    );

    const prompted = await runInTerminal(
      cwd,
      ["deploy", "--dry-run"],
      [
        // Enter accepts preselected Cloudflare adapter.
        { waitFor: "Host adapter", send: "\r" },
      ],
    );
    expect(prompted.exitCode, prompted.output).toBe(0);
    expect(prompted.remainingSteps).toBe(0);
    expect(prompted.output).toContain("Built cloudflare deployment");

    const nonInteractive = await runInTerminal(cwd, [
      "deploy",
      "--dry-run",
      "--no-interactive",
    ]);
    expect(nonInteractive.exitCode).toBe(1);
    expect(nonInteractive.output).not.toContain("Vercel Functions");
    expect(nonInteractive.output).toContain("ADAPTER_REQUIRED");

    const inCI = await runInTerminal(cwd, ["deploy", "--dry-run"], [], {
      CI: "true",
    });
    expect(inCI.exitCode).toBe(1);
    expect(inCI.output).not.toContain("Vercel Functions");
    expect(inCI.output).toContain("ADAPTER_REQUIRED");
  }, 15_000);
});
