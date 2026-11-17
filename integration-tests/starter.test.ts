import { test } from "bun:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

function run(cwd: string, command: [string, ...string[]]) {
  const result = spawnSync(command[0], command.slice(1), {
    cwd,
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, `Command failed: ${command.join(" ")}`);
}

test("the packed CLI generates a starter that installs, typechecks, and builds for every provider", () => {
  const version = readFileSync(join(root, ".bun-version"), "utf8").trim();
  assert.equal(Bun.version, version, `Run this test with Bun ${version}`);
  const temporary = mkdtempSync(join(tmpdir(), "discord0-starter-"));
  try {
    const archive = join(temporary, "discord0.tgz");
    run(root, [
      process.execPath,
      "pm",
      "pack",
      "--filename",
      archive,
      "--ignore-scripts",
      "--quiet",
    ]);
    run(temporary, ["tar", "-xf", archive]);
    run(temporary, [
      process.execPath,
      join(temporary, "package", "bin", "create.mjs"),
      "create",
      "app",
    ]);
    const app = join(temporary, "app");
    assert.equal(
      readFileSync(join(app, ".bun-version"), "utf8").trim(),
      version,
    );
    run(app, [process.execPath, "install"]);
    run(app, [process.execPath, "install", "--frozen-lockfile"]);
    run(app, [process.execPath, "run", "typecheck"]);
    for (const provider of ["cloudflare", "vercel", "netlify"])
      run(app, [
        process.execPath,
        "run",
        "deploy",
        provider,
        "--prod",
        "--dry-run",
      ]);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}, 60_000);
