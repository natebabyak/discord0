import { test } from "bun:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Follows the README from a clean directory with each package manager, using
// packed tarballs in place of the registry. Needs node, npm, pnpm, and yarn on
// PATH, plus registry access for third-party dependencies.
const packages = fileURLToPath(new URL("../../", import.meta.url));
const managers = ["npm", "pnpm", "yarn", "bun"] as const;
type Manager = (typeof managers)[number];

// Each manager sets its own user agent; don't pass on the one `bun run` set.
const { npm_config_user_agent: _, ...inherited } = process.env;
const env = {
  ...inherited,
  // CI makes Yarn refuse to write a lockfile; these projects have none yet.
  YARN_ENABLE_IMMUTABLE_INSTALLS: "false",
  COREPACK_ENABLE_DOWNLOAD_PROMPT: "0",
};

function run(cwd: string, command: [string, ...string[]]) {
  const result = spawnSync(command[0], command.slice(1), {
    cwd,
    env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error) throw result.error;
  const output = `${result.stdout}\n${result.stderr}`;
  assert.equal(
    result.status,
    0,
    `Command failed in ${cwd}: ${command.join(" ")}\n${output}`,
  );
  return output;
}

/** The README's commands for each manager. */
const commands: Record<
  Manager,
  { install: string[]; script: (name: string) => string[]; exec: string[] }
> = {
  npm: {
    install: ["npm", "install"],
    script: (name) => ["npm", "run", name],
    exec: ["npm", "exec", "--"],
  },
  pnpm: {
    install: ["pnpm", "install"],
    script: (name) => ["pnpm", "run", name],
    exec: ["pnpm", "exec"],
  },
  yarn: {
    install: ["yarn", "install"],
    script: (name) => ["yarn", "run", name],
    exec: ["yarn", "exec"],
  },
  bun: {
    install: [process.execPath, "install"],
    script: (name) => [process.execPath, "run", name],
    exec: [process.execPath, "x"],
  },
};

test("npx discord0 init, then install, type check, and build with npm, pnpm, Yarn, and Bun", () => {
  const temporary = mkdtempSync(join(tmpdir(), "discord0-managers-"));
  try {
    const versions: Record<string, string> = {
      node: run(temporary, ["node", "--version"]).trim(),
      bun: process.versions.bun!,
    };
    for (const manager of ["npm", "pnpm", "yarn"])
      versions[manager] = run(temporary, [manager, "--version"]).trim();
    console.log(`Versions: ${JSON.stringify(versions)}`);

    const tarballs: Record<string, string> = {};
    for (const name of ["discord0", "adapter-cloudflare"]) {
      tarballs[name] = join(temporary, `${name}.tgz`);
      run(join(packages, name), [
        process.execPath,
        "pm",
        "pack",
        "--filename",
        tarballs[name],
        "--ignore-scripts",
        "--quiet",
      ]);
    }

    // `npx discord0 init my-bot`, from the packed package.
    const init = run(temporary, [
      "npx",
      "--yes",
      `--package=${tarballs.discord0}`,
      "discord0",
      "init",
      "starter",
    ]);
    assert.match(init, /npm install/);
    const starter = join(temporary, "starter");

    for (const manager of managers) {
      const app = join(temporary, `app-${manager}`);
      cpSync(starter, app, { recursive: true });
      const manifest = JSON.parse(
        readFileSync(join(app, "package.json"), "utf8"),
      );
      manifest.dependencies.discord0 = `file:${tarballs.discord0}`;
      manifest.devDependencies["@discord0/adapter-cloudflare"] =
        `file:${tarballs["adapter-cloudflare"]}`;
      writeFileSync(join(app, "package.json"), JSON.stringify(manifest));
      const { install, script, exec } = commands[manager];
      run(app, install as [string, ...string[]]);
      run(app, script("typecheck") as [string, ...string[]]);
      run(app, script("test") as [string, ...string[]]);
      const help = run(app, [
        ...(exec as [string, ...string[]]),
        "discord0",
        "--help",
      ]);
      assert.match(help, /Usage: discord0 <command>/);
      const built = run(app, [
        ...(exec as [string, ...string[]]),
        "discord0",
        "deploy",
        "--dry-run",
      ]);
      assert.match(built, /npx wrangler deploy/);
      assert.ok(
        existsSync(join(app, ".discord0", "cloudflare", "worker.mjs")),
        `${manager}: no bundle`,
      );
      console.log(`${manager} ${versions[manager]}: passed`);
    }
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}, 600_000);

test("the Node bundle sends task and deferred reply bodies", async () => {
  const temporary = mkdtempSync(join(tmpdir(), "discord0-node-rest-"));
  try {
    const src = join(packages, "discord0", "src");
    const entry = join(temporary, "entry.ts");
    const output = join(temporary, "entry.mjs");
    writeFileSync(
      entry,
      `
      import assert from "node:assert/strict";
      import { Discord } from ${JSON.stringify(join(src, "discord.ts"))};
      import { createREST } from ${JSON.stringify(join(src, "rest/create-rest.ts"))};
      import { restKey } from ${JSON.stringify(join(src, "rest/internal.ts"))};
      import { buildCommand } from ${JSON.stringify(join(src, "testing/build.ts"))};

      const requests = [];
      const app = new Discord({
        [restKey]: createREST({
          fetch: async (request) => {
            requests.push([request.method, await request.json()]);
            if (requests.length === 1)
              return Response.json({ retry_after: 0 }, { status: 429 });
            return Response.json({ id: "accepted" });
          },
        }),
      });
      app.task("post", "* * * * *", (c) => c.send("100000000000000001", "task"));
      app.command("post", "Send a deferred reply", async (c) => {
        await c.defer();
        return "reply";
      });
      await app.runTask("post");
      const { response, completion } = app.dispatch(buildCommand(app, "post"));
      assert.equal((await response).type, 5);
      await completion;
      assert.deepEqual(requests, [
        ["POST", { content: "task" }],
        ["POST", { content: "task" }],
        ["PATCH", { content: "reply" }],
      ]);
    `,
    );
    const built = await Bun.build({
      entrypoints: [entry],
      target: "node",
      naming: "entry.mjs",
      outdir: temporary,
    });
    assert.ok(built.success);
    run(temporary, ["node", output]);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});
