#!/usr/bin/env bun

import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { emitKeypressEvents } from "node:readline";
import { stdin, stdout } from "node:process";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const INSTALL_OPTIONS = ["bun", "npm", "pnpm", "yarn"];
const TEMPLATE_OPTIONS = ["ping"];
const ACCENT = "\x1b[38;2;139;92;246m";
const SUCCESS = "\x1b[38;2;16;185;129m";
const MUTED = "\x1b[38;2;148;163;184m";
const RESET = "\x1b[0m";

const TEMPLATES_ROOT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "templates",
);

function usage() {
  console.log(`${accent("discord.ts create")}`);
  console.log(
    `${muted("Usage:")} create [project-name] [--force] [--template <ping>] [--install <bun|npm|pnpm|yarn>]`,
  );
  console.log(
    `${muted("Flags:")}
  -f, --force      Allow scaffolding into non-empty directories
  -t, --template   Starter template to use (currently: ping)
  -i, --install    Install tool preference`,
  );
}

function parseArgs(argv) {
  const args = [...argv];
  let force = false;
  let projectName;
  let installTool;
  let template;

  if (args[0] === "create") args.shift();

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "--help" || arg === "-h") return { help: true };
    if (arg === "--force" || arg === "-f") {
      force = true;
      continue;
    }
    if (arg === "--template" || arg === "-t") {
      const value = args[i + 1];
      if (!value) throw new Error("Missing value for --template");
      template = value;
      i += 1;
      continue;
    }
    if (arg === "--install" || arg === "-i" || arg === "--package-manager" || arg === "--pm") {
      const value = args[i + 1];
      if (!value) throw new Error("Missing value for --install");
      installTool = value;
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
    installTool,
    template,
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

function success(text) {
  return `${SUCCESS}${text}${RESET}`;
}

function muted(text) {
  return `${MUTED}${text}${RESET}`;
}

function pipe(text) {
  return `${accent("│")} ${text}`;
}

async function selectWithArrows(options, title, hint) {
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
      `${accent("┌")} ${accent(title)} ${accent("┐")}`,
      pipe(hint),
      ...options.map((option, optionIndex) => {
        const selected = optionIndex === index;
        const pointer = selected ? accent("❯") : " ";
        const label = selected ? accent(option) : muted(option);
        return `${accent("│")} ${pointer} ${label}`;
      }),
      `${accent("└")} ${muted("Press Enter to confirm")} ${accent("┘")}`,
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

async function selectInstallTool(initialChoice) {
  if (initialChoice) {
    if (!INSTALL_OPTIONS.includes(initialChoice)) {
      throw new Error(
        `Invalid install option "${initialChoice}". Use one of: ${INSTALL_OPTIONS.join(", ")}`,
      );
    }
    return initialChoice;
  }

  return selectWithArrows(
    INSTALL_OPTIONS,
    "discord.ts create",
    "Choose an install tool",
  );
}

async function selectTemplate(initialChoice) {
  if (initialChoice) {
    if (!TEMPLATE_OPTIONS.includes(initialChoice)) {
      throw new Error(
        `Invalid template "${initialChoice}". Use one of: ${TEMPLATE_OPTIONS.join(", ")}`,
      );
    }
    return initialChoice;
  }
  return TEMPLATE_OPTIONS[0];
}

function nextStepCommands(installTool) {
  if (installTool === "npm") return { install: "npm install", start: "npm start" };
  if (installTool === "pnpm") return { install: "pnpm install", start: "pnpm start" };
  if (installTool === "yarn") return { install: "yarn install", start: "yarn start" };
  return { install: "bun install", start: "bun start" };
}

function runCommand(command, args, cwd, context) {
  const result = spawnSync(command, args, {
    cwd,
    stdio: "pipe",
    encoding: "utf8",
  });
  if (result.status !== 0) {
    throw new Error(
      `${context}\n${result.stderr || result.stdout || "Command failed."}`,
    );
  }
}

function runInit(installTool, targetDir) {
  const initCommands = {
    bun: ["bun", ["init", "-y"]],
    npm: ["npm", ["init", "-y"]],
    pnpm: ["pnpm", ["init", "-y"]],
    yarn: ["yarn", ["init", "-y"]],
  };
  const [command, args] = initCommands[installTool];
  runCommand(
    command,
    args,
    targetDir,
    `Failed to initialize project with ${installTool}.`,
  );
}

async function addFrameworkDependency(targetDir, installTool) {
  const packageJsonPath = join(targetDir, "package.json");
  const current = JSON.parse(await readFile(packageJsonPath, "utf8"));
  const next = {
    ...current,
    dependencies: {
      ...(current.dependencies ?? {}),
      "@natebabyak/discord.ts": "latest",
    },
  };
  await writeText(packageJsonPath, `${JSON.stringify(next, null, 2)}\n`);
}

async function updatePackageJsonIfPresent(targetDir, projectName, installTool) {
  const packageJsonPath = join(targetDir, "package.json");
  try {
    const current = JSON.parse(await readFile(packageJsonPath, "utf8"));
    const nextJson = {
      ...current,
      name: projectName,
      private: true,
      type: "module",
      main: "src/index.ts",
      module: "src/index.ts",
      scripts: {
        ...(current.scripts ?? {}),
        start: "bun src/index.ts",
      },
    };
    await writeText(packageJsonPath, `${JSON.stringify(nextJson, null, 2)}\n`);
  } catch {
    // package.json may not exist for some init flows; that's expected.
  }
}

async function writeProjectReadme(targetDir, projectName, installTool) {
  const { install, start } = nextStepCommands(installTool);
  const readme = `# ${projectName}

Created with \`@natebabyak/discord.ts\`.

## Run locally

\`\`\`sh
${install}
${start}
\`\`\`

## Configure

Copy values into \`.env.local\`:

- \`DISCORD_TOKEN\`
- \`DISCORD_APPLICATION_ID\`
- \`DISCORD_PUBLIC_KEY\`
- \`DISCORD_GUILD_ID\`
`;
  await writeText(join(targetDir, "README.md"), readme);
}

async function copyTemplateDirectory(templateName, targetDir) {
  const templateDir = resolve(TEMPLATES_ROOT, templateName);
  const entries = await readdir(templateDir, { withFileTypes: true });

  await Promise.all(
    entries.map(async (entry) => {
      const sourcePath = join(templateDir, entry.name);
      const targetPath = join(targetDir, entry.name);

      if (entry.isDirectory()) {
        await mkdir(targetPath, { recursive: true });
        await copyTemplateDirectory(join(templateName, entry.name), targetPath);
        return;
      }

      if (entry.isFile()) {
        const content = await readFile(sourcePath, "utf8");
        await writeText(targetPath, content);
      }
    }),
  );
}

async function scaffold(projectName, force, template, installTool) {
  const targetDir = resolve(process.cwd(), projectName);
  await ensureDir(targetDir, force);
  runInit(installTool, targetDir);
  await updatePackageJsonIfPresent(targetDir, projectName, installTool);
  await copyTemplateDirectory(template, targetDir);
  await addFrameworkDependency(targetDir, installTool);
  await writeProjectReadme(targetDir, projectName, installTool);
  await rm(join(targetDir, "index.ts"), { force: true });
  await rm(join(targetDir, "main.ts"), { force: true });
  const envExamplePath = join(targetDir, ".env.example");
  const envLocalPath = join(targetDir, ".env.local");
  const envExample = await readFile(envExamplePath, "utf8");
  await writeText(envLocalPath, envExample);

  const { install, start } = nextStepCommands(installTool);

  console.log(`${accent("┌")} ${success("Project created")} ${accent("┐")}`);
  console.log(pipe(`Name: ${projectName}`));
  console.log(pipe(`Template: ${template}`));
  console.log(pipe(`Install tool: ${installTool}`));
  console.log(pipe(""));
  console.log(pipe(muted("Next steps")));
  console.log(pipe(`cd ${projectName}`));
  console.log(pipe(install));
  console.log(pipe(start));
  console.log(`${accent("└")} ${success("Happy building")} ${accent("┘")}`);

}

async function main() {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.help) {
    usage();
    return;
  }
  const template = await selectTemplate(parsed.template);
  const installTool = await selectInstallTool(parsed.installTool);
  await scaffold(parsed.projectName, parsed.force, template, installTool);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
