import { expect, test } from "bun:test";

import { addDevCommand, packageManager } from "../src/package-manager";

test("names the package manager from its user agent, defaulting to npm", () => {
  expect(packageManager("npm/11.6.0 node/v24.11.0 linux x64")).toBe("npm");
  expect(packageManager("pnpm/10.20.0 npm/? node/v24.11.0")).toBe("pnpm");
  expect(packageManager("yarn/4.10.3 npm/? node/v24.11.0")).toBe("yarn");
  expect(packageManager("bun/1.4.4 npm/? node/v24.3.0")).toBe("bun");
  expect(packageManager("")).toBe("npm");
});

test("spells each manager's dev dependency install", () => {
  const name = "@discord0/adapter-vercel";
  expect(addDevCommand(name, "npm")).toBe(`npm install -D ${name}`);
  expect(addDevCommand(name, "pnpm")).toBe(`pnpm add -D ${name}`);
  expect(addDevCommand(name, "yarn")).toBe(`yarn add -D ${name}`);
  expect(addDevCommand(name, "bun")).toBe(`bun add -d ${name}`);
});

test("pins the Bun binaries the CLI falls back to to the repo's Bun", async () => {
  const manifest = await Bun.file(
    new URL("../package.json", import.meta.url),
  ).json();
  const root = await Bun.file(
    new URL("../../../package.json", import.meta.url),
  ).json();
  const version = root.packageManager.replace(/^bun@/, "");
  const launcher = await Bun.file(
    new URL("../bin/discord0.js", import.meta.url),
  ).text();
  expect(launcher).toContain(
    `const minimum = [${version.split(".").join(", ")}];`,
  );
  const binaries = Object.entries(manifest.optionalDependencies);
  expect(binaries.length).toBeGreaterThan(0);
  for (const [name, range] of binaries) {
    expect(name).toStartWith("@oven/bun-");
    expect(range).toBe(version);
  }
});
