import { test } from "bun:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const packages = fileURLToPath(new URL("../../", import.meta.url));
const root = join(packages, "..");
const adapters = ["cloudflare", "vercel", "netlify", "aws", "node", "bun"];

function run(cwd: string, command: [string, ...string[]]) {
  const result = spawnSync(command[0], command.slice(1), {
    cwd,
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, `Command failed: ${command.join(" ")}`);
}

/** Pack a workspace package and unpack it as a sibling directory, like an install. */
function unpack(name: string, temporary: string, as: string) {
  const archive = join(temporary, `${as}.tgz`);
  run(join(packages, name), [
    process.execPath,
    "pm",
    "pack",
    "--filename",
    archive,
    "--ignore-scripts",
    "--quiet",
  ]);
  mkdirSync(join(temporary, as));
  run(temporary, ["tar", "-xf", archive, "-C", as, "--strip-components=1"]);
}

test("the packed CLI generates a starter that installs, type checks, and builds for every adapter", () => {
  const version = JSON.parse(
    readFileSync(join(root, "package.json"), "utf8"),
  ).packageManager.replace(/^bun@/, "");
  assert.equal(Bun.version, version, `Run this test with Bun ${version}`);
  const temporary = mkdtempSync(join(tmpdir(), "discord0-starter-"));
  try {
    unpack("discord0", temporary, "discord0");
    for (const adapter of adapters)
      unpack(`adapter-${adapter}`, temporary, `adapter-${adapter}`);
    run(temporary, [
      process.execPath,
      join(temporary, "discord0", "bin", "discord0.ts"),
      "init",
      "app",
    ]);
    const app = join(temporary, "app");
    assert.equal(
      readFileSync(join(app, ".bun-version"), "utf8").trim(),
      version,
    );
    // init installs one adapter; add the others to build every target.
    const manifest = JSON.parse(
      readFileSync(join(app, "package.json"), "utf8"),
    );
    for (const adapter of adapters)
      manifest.devDependencies[`@discord0/adapter-${adapter}`] =
        `file:../adapter-${adapter}`;
    writeFileSync(join(app, "package.json"), JSON.stringify(manifest));
    run(app, [process.execPath, "install"]);
    run(app, [process.execPath, "install", "--frozen-lockfile"]);
    run(app, [process.execPath, "run", "typecheck"]);
    for (const adapter of adapters)
      run(app, [
        process.execPath,
        "x",
        "discord0",
        "deploy",
        adapter,
        "--prod",
        "--dry-run",
      ]);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}, 120_000);
