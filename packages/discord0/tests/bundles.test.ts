import { afterAll, expect, test } from "bun:test";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { buildDeployment, type HostedAdapter } from "../src/deploy";

const packageDirectory = fileURLToPath(new URL("..", import.meta.url));
/** Strings only `discord0/testing` contains, even minified. */
const markers = ["discord0/testing has no fake", "test-token-"];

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
