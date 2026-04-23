#!/usr/bin/env node

import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { emitKeypressEvents } from "node:readline";
import { stdin, stdout } from "node:process";
import { spawnSync } from "node:child_process";

const PACKAGE_MANAGERS = ["bun", "npm", "pnpm", "yarn"];
const ACCENT = "\x1b[38;2;125;125;255m";
const RESET = "\x1b[0m";

const INDEX_TEMPLATE = `import { Client } from "@natebabyak/discord.ts";

const client = new Client();

await client.login();
`;

const PING_TEMPLATE = `import { SlashCommand } from "@natebabyak/discord.ts";

export default new SlashCommand("ping", "Replies with Pong!").handle(
  async (ctx) => {
    await ctx.reply({ content: "Pong!" });
  },
);
`;

const ENV_TEMPLATE = `DISCORD_TOKEN=""
DISCORD_APPLICATION_ID=""
DISCORD_PUBLIC_KEY=""
DISCORD_GUILD_ID=""
`;

function usage() {
  console.log(
    "Usage: create [project-name] [--force] [--package-manager <bun|npm|pnpm|yarn>]",
  );
}

function parseArgs(argv) {
  const args = [...argv];
  let force = false;
  let projectName;
  let packageManager;

  if (args[0] === "create") args.shift();

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "--help" || arg === "-h") return { help: true };
    if (arg === "--force" || arg === "-f") {
      force = true;
      continue;
    }
    if (arg === "--package-manager" || arg === "--pm") {
      const value = args[i + 1];
      if (!value) throw new Error("Missing value for --package-manager");
      packageManager = value;
      i += 1;
      continue;
    }
    if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    }
    if (!projectName) {
      projectName = arg;
      continue;
    }
    throw new Error(`Unexpected argument: ${arg}`);
  }

  return {
    help: false,
    force,
    projectName: projectName ?? "discord-bot",
    packageManager,
  };
}

async function ensureDir(targetDir, force) {
  await mkdir(targetDir, { recursive: true });
  const entries = await readdir(targetDir);
  if (entries.length > 0 && !force) {
    throw new Error(
      `Directory "${targetDir}" is not empty. Re-run with --force to continue.`,
    );
  }
}

async function writeText(path, text) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, text, "utf8");
}

function accent(text) {
  return `${ACCENT}${text}${RESET}`;
}

function pipe(text) {
  return `${accent("│")} ${text}`;
}

async function selectWithArrows(options) {
  if (!stdin.isTTY || !stdout.isTTY) return options[0];

  let index = 0;
  let renderedLines = 0;

  const render = () => {
    if (renderedLines > 0) {
      for (let i = 0; i < renderedLines; i += 1) {
        stdout.write("\x1b[1A\x1b[2K");
      }
    }

    const lines = [
      `${accent("┌")} ${accent("discord.ts create")} ${accent("┐")}`,
      pipe("Use arrow keys to choose a package manager"),
      ...options.map((option, optionIndex) => {
        const selected = optionIndex === index;
        const pointer = selected ? accent("❯") : " ";
        const label = selected ? accent(option) : option;
        return `${accent("│")} ${pointer} ${label}`;
      }),
      `${accent("└")} ${accent("Press Enter to confirm")} ${accent("┘")}`,
    ];

    stdout.write(`${lines.join("\n")}\n`);
    renderedLines = lines.length;
  };

  return new Promise((resolveChoice, rejectChoice) => {
    const cleanup = () => {
      stdin.off("keypress", onKeypress);
      if (stdin.isTTY) stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
    };

    const onKeypress = (_str, key) => {
      if (key.name === "up") {
        index = (index - 1 + options.length) % options.length;
        render();
        return;
      }
      if (key.name === "down") {
        index = (index + 1) % options.length;
        render();
        return;
      }
      if (key.name === "return") {
        const choice = options[index];
        cleanup();
        resolveChoice(choice);
        return;
      }
      if (key.name === "c" && key.ctrl) {
        cleanup();
        rejectChoice(new Error("Cancelled."));
      }
    };

    emitKeypressEvents(stdin);
    if (stdin.isTTY) stdin.setRawMode(true);
    stdin.resume();
    stdin.on("keypress", onKeypress);
    render();
  });
}

async function selectPackageManager(initialChoice) {
  if (initialChoice) {
    if (!PACKAGE_MANAGERS.includes(initialChoice)) {
      throw new Error(
        `Invalid package manager "${initialChoice}". Use one of: ${PACKAGE_MANAGERS.join(", ")}`,
      );
    }
    return initialChoice;
  }

  return selectWithArrows(PACKAGE_MANAGERS);
}

function nextStepCommands(pm) {
  if (pm === "npm") return { install: "npm install", start: "npm start" };
  if (pm === "pnpm") return { install: "pnpm install", start: "pnpm start" };
  if (pm === "yarn") return { install: "yarn install", start: "yarn start" };
  return { install: "bun install", start: "bun start" };
}

function runInit(packageManager, targetDir) {
  const initCommands = {
    bun: ["bun", ["init", "-y"]],
    npm: ["npm", ["init", "-y"]],
    pnpm: ["pnpm", ["init", "-y"]],
    yarn: ["yarn", ["init", "-y"]],
  };
  const [command, args] = initCommands[packageManager];
  const result = spawnSync(command, args, {
    cwd: targetDir,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    throw new Error(
      `Failed to initialize project with ${packageManager}.\n${result.stderr || result.stdout || ""}`,
    );
  }
}

async function updatePackageJson(targetDir, projectName) {
  const packageJsonPath = join(targetDir, "package.json");
  const currentJson = JSON.parse(await readFile(packageJsonPath, "utf8"));
  const nextJson = {
    ...currentJson,
    name: projectName,
    private: true,
    type: "module",
    scripts: {
      ...(currentJson.scripts ?? {}),
      start: "bun index.ts",
    },
    dependencies: {
      ...(currentJson.dependencies ?? {}),
      "@natebabyak/discord.ts": "latest",
    },
  };
  await writeText(`${targetDir}/package.json`, `${JSON.stringify(nextJson, null, 2)}\n`);
}

async function scaffold(projectName, force, packageManager) {
  const targetDir = resolve(process.cwd(), projectName);
  await ensureDir(targetDir, force);
  runInit(packageManager, targetDir);
  await updatePackageJson(targetDir, projectName);

  const { install, start } = nextStepCommands(packageManager);

  const files = {
    ".gitignore": ".env.local\n",
    ".env.local": ENV_TEMPLATE,
    ".env.example": ENV_TEMPLATE,
    "index.ts": INDEX_TEMPLATE,
    "src/commands/ping.ts": PING_TEMPLATE,
  };

  await Promise.all(
    Object.entries(files).map(([relPath, content]) =>
      writeText(join(targetDir, relPath), content),
    ),
  );

  console.log(`${accent("┌")} ${accent("Project created")} ${accent("┐")}`);
  console.log(pipe(`Name: ${projectName}`));
  console.log(pipe(`Package manager: ${packageManager}`));
  console.log(pipe(`cd ${projectName}`));
  console.log(pipe(install));
  console.log(pipe(start));
  console.log(`${accent("└")} ${accent("Happy building")} ${accent("┘")}`);
}

async function main() {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.help) {
    usage();
    return;
  }
  const packageManager = await selectPackageManager(parsed.packageManager);
  await scaffold(parsed.projectName, parsed.force, packageManager);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
