import { afterAll, expect, test } from "bun:test";
import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { InteractionType } from "discord-api-types/v10";

import { buildDeployment, type HostedAdapter } from "../src/deploy";
import { base, slash } from "./fixtures";

const packageDirectory = fileURLToPath(new URL("..", import.meta.url));
/** Strings only `discord0/testing` contains, even minified. */
const markers = ["discord0/testing has no fake", "test-token-"];
/** Strings only `@clack/prompts` (and `@clack/core`) contain, even minified. */
const clackMarkers = ["clack:cancel", "JetBrains-JediTerm"];
/**
 * Unminified starter workers were ~269 KB on 2026-11-22; minified settles near
 * 140 KB. Stay well under the old size so a minify regression fails CI.
 */
const maxStarterBytes = 180_000;

let root: string | undefined;
afterAll(() => root && rm(root, { recursive: true, force: true }));

/** The starter's source, with its test, and discord0 installed. */
async function starter(): Promise<string> {
  root = await mkdtemp(join(tmpdir(), "discord0-bundles-"));
  await cp(join(packageDirectory, "template", "src"), join(root, "src"), {
    recursive: true,
  });
  await writeFile(join(root, "package.json"), '{ "name": "bundle-test" }');
  await mkdir(join(root, "node_modules"));
  await symlink(packageDirectory, join(root, "node_modules", "discord0"));
  await writeFile(
    join(root, "runtime.js"),
    "export const wrap = (app) => ({ fetch: app.fetch });",
  );
  return root;
}

const adapter = (cwd: string) =>
  ({
    name: "bundle",
    runtime: { module: join(cwd, "runtime.js"), export: "wrap" },
    platform: "browser",
    output: "worker.mjs",
    command: () => ["true"],
    urlPatterns: [],
    urlHint: "nowhere",
  }) satisfies HostedAdapter;

test("interaction worker bundles leave out discord0/testing", async () => {
  const cwd = await starter();
  expect(await readFile(join(cwd, "src", "index.test.ts"), "utf8")).toContain(
    "discord0/testing",
  );
  const built = await buildDeployment(adapter(cwd), "src/index.ts", cwd);
  const code = await readFile(join(built.directory, "worker.mjs"), "utf8");
  expect(code).toContain("Pong!");
  for (const marker of markers) expect(code).not.toContain(marker);

  // The markers do find the helpers when an entry imports them.
  await writeFile(
    join(cwd, "src", "with-testing.ts"),
    'import app from "./index";\nimport { createTestClient } from "discord0/testing";\nexport default { fetch: app.fetch, client: createTestClient(app) };',
  );
  const leaky = await buildDeployment(adapter(cwd), "src/with-testing.ts", cwd);
  const leakyCode = await readFile(join(leaky.directory, "worker.mjs"), "utf8");
  for (const marker of markers) expect(leakyCode).toContain(marker);
});

async function sourceFiles(directory: string): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await sourceFiles(path)));
    else if (/\.[cm]?[jt]s$/.test(entry.name)) files.push(path);
  }
  return files;
}

test("interaction worker bundles leave out @clack/prompts and src/ never imports it", async () => {
  const cwd = root ?? (await starter());
  const built = await buildDeployment(adapter(cwd), "src/index.ts", cwd);
  const code = await readFile(join(built.directory, "worker.mjs"), "utf8");
  for (const marker of clackMarkers) expect(code).not.toContain(marker);

  // The markers do find clack when an entry imports it.
  const clackEntry = fileURLToPath(import.meta.resolve("@clack/prompts"));
  await writeFile(
    join(cwd, "src", "with-clack.ts"),
    `import app from "./index";\nimport { isCancel, select } from ${JSON.stringify(clackEntry)};\nexport default { fetch: app.fetch, isCancel, select };`,
  );
  const leaky = await buildDeployment(
    { ...adapter(cwd), platform: "node" },
    "src/with-clack.ts",
    cwd,
  );
  const leakyCode = await readFile(join(leaky.directory, "worker.mjs"), "utf8");
  for (const marker of clackMarkers) expect(leakyCode).toContain(marker);

  // Never import @clack/* from src/, and only dynamically import it from bin/.
  for (const file of await sourceFiles(join(packageDirectory, "src"))) {
    const source = await readFile(file, "utf8");
    expect(source, file).not.toMatch(/["']@clack\/(?:prompts|core)["']/);
  }
  const binFiles = await sourceFiles(join(packageDirectory, "bin"));
  let dynamicImportCount = 0;
  for (const file of binFiles) {
    const source = await readFile(file, "utf8");
    // Static runtime imports (excluding `import type` / `typeof import(...)`) are disallowed.
    expect(source, file).not.toMatch(
      /^\s*import(?!\s+type\b)[^;\n]*from\s+["']@clack\/(?:prompts|core)["']/m,
    );
    if (/await\s+import\(\s*["']@clack\/prompts["']\s*\)/.test(source))
      dynamicImportCount++;
  }
  expect(dynamicImportCount).toBeGreaterThan(0);
});

test("the starter deployment bundle is minified with a linked sourcemap", async () => {
  const cwd = root ?? (await starter());
  const built = await buildDeployment(adapter(cwd), "src/index.ts", cwd);
  const bundle = join(built.directory, "worker.mjs");
  const code = await readFile(bundle, "utf8");
  expect((await stat(bundle)).size).toBeLessThan(maxStarterBytes);
  // Minified output is mostly one line; unminified starter workers had 5k+.
  expect(code.split("\n").length).toBeLessThan(50);
  expect(code).toContain("//# sourceMappingURL=worker.mjs.map");
  expect(await Bun.file(join(built.directory, "worker.mjs.map")).exists()).toBe(
    true,
  );

  const keys = await crypto.subtle.generateKey("Ed25519", true, [
    "sign",
    "verify",
  ]);
  if (!("privateKey" in keys)) throw new Error("Expected an Ed25519 key pair");
  const publicKey = Buffer.from(
    await crypto.subtle.exportKey("raw", keys.publicKey),
  ).toString("hex");
  const signed = async (body: unknown) => {
    const text = JSON.stringify(body);
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const signature = await crypto.subtle.sign(
      "Ed25519",
      keys.privateKey,
      new TextEncoder().encode(timestamp + text),
    );
    return new Request("https://bot.example/interactions", {
      method: "POST",
      body: text,
      headers: {
        "x-signature-ed25519": Buffer.from(signature).toString("hex"),
        "x-signature-timestamp": timestamp,
      },
    });
  };

  const previous = process.env.DISCORD_PUBLIC_KEY;
  process.env.DISCORD_PUBLIC_KEY = publicKey;
  try {
    const module = await import(
      `${pathToFileURL(bundle).href}?minify=${Date.now()}`
    );
    const pong = await module.default.fetch(
      await signed({ ...base, type: InteractionType.Ping }),
    );
    expect(pong.status).toBe(200);
    expect(await pong.json()).toEqual({ type: 1 });
    const reply = await module.default.fetch(await signed(slash()));
    expect(reply.status).toBe(200);
    expect(await reply.json()).toMatchObject({
      type: 4,
      data: { content: "Pong!" },
    });
  } finally {
    if (previous === undefined) delete process.env.DISCORD_PUBLIC_KEY;
    else process.env.DISCORD_PUBLIC_KEY = previous;
  }
});

test("the starter's test passes through discord0 test", async () => {
  const cwd = root ?? (await starter());
  const result = Bun.spawnSync(
    [process.execPath, join(packageDirectory, "bin", "cli.ts"), "test"],
    { cwd, stdout: "pipe", stderr: "pipe" },
  );
  const output = `${result.stdout}${result.stderr}`;
  expect(output).toMatch(/\b1 pass\b/);
  expect(result.exitCode).toBe(0);
});
