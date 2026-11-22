#!/usr/bin/env node
// The CLI is TypeScript that runs on Bun. This launcher is plain JavaScript,
// so `npx`, `pnpm dlx`, `yarn dlx`, and package scripts can start it from
// Node too. It runs the CLI in place on a supported Bun, and otherwise on the
// Bun binary installed with this package: the optional `@oven/bun-*`
// dependency for this platform, the same binaries the `bun` package uses.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { constants } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const minimum = [1, 4, 4];
const cli = fileURLToPath(new URL("./cli.ts", import.meta.url));

/** @param {string} version */
function supported(version) {
  const parts = version.split(/[.+-]/).slice(0, 3).map(Number);
  for (let index = 0; index < minimum.length; index++) {
    const part = parts[index] ?? 0;
    if (part !== minimum[index]) return part > minimum[index];
  }
  return true;
}

/** The binary from this platform's `@oven/bun-*` package, if installed. */
function installedBun() {
  const arch = { x64: "x64", arm64: "aarch64" }[process.arch];
  if (!arch) return undefined;
  const os = process.platform;
  const names =
    os === "linux"
      ? [`linux-${arch}`, `linux-${arch}-musl`]
      : os === "android"
        ? [`linux-${arch}-android`]
        : os === "win32"
          ? [`windows-${arch}`]
          : [`${os}-${arch}`];
  const require = createRequire(import.meta.url);
  for (const name of names) {
    try {
      const directory = dirname(
        require.resolve(`@oven/bun-${name}/package.json`),
      );
      const binary = join(directory, "bin", os === "win32" ? "bun.exe" : "bun");
      if (existsSync(binary)) return binary;
    } catch {
      // Not installed for this platform; try the next candidate.
    }
  }
  return undefined;
}

if (process.versions.bun && supported(process.versions.bun)) {
  await import(cli);
} else {
  const bun = installedBun() ?? "bun";
  const child = spawn(bun, [cli, ...process.argv.slice(2)], {
    stdio: "inherit",
  });
  // The terminal sends Ctrl+C to both processes; let the CLI handle it.
  const forward = (/** @type {NodeJS.Signals} */ signal) => {
    if (signal !== "SIGINT") child.kill(signal);
  };
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"])
    process.on(signal, forward);
  child.on("error", (error) => {
    console.error(
      /** @type {NodeJS.ErrnoException} */ (error).code === "ENOENT"
        ? `discord0 runs on Bun ${minimum.join(".")} or newer, which wasn't installed with it. Reinstall discord0, or install Bun: https://bun.sh`
        : error.message,
    );
    process.exit(1);
  });
  child.on("exit", (code, signal) => {
    process.exitCode = code ?? 128 + (signal ? constants.signals[signal] : 0);
  });
}
