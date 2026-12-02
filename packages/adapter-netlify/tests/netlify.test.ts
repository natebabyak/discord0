import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { buildDeployment, deploymentEndpoint } from "discord0";

import { netlify } from "../src";
import adapter from "../src/adapter";

const target = adapter();

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true });
});

test("forwards the request and the invocation context's waitUntil", async () => {
  const request = new Request("https://bot.example/interactions");
  const completion = Promise.resolve();
  const promises: Promise<void>[] = [];
  const context = {
    waitUntil(promise: Promise<void>) {
      expect(this).toBe(context);
      promises.push(promise);
    },
  };
  const response = await netlify({
    fetch(actual, execution) {
      expect(actual).toBe(request);
      execution!.waitUntil(completion);
      return new Response("ok");
    },
  })(request, context);
  expect(await response.text()).toBe("ok");
  expect(promises).toEqual([completion]);
});

test("builds a function routed at a custom interactions path", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "discord0-netlify-"));
  roots.push(cwd);
  await mkdir(join(cwd, "src"));
  await writeFile(join(cwd, "package.json"), '{"name":"my-bot"}');
  await writeFile(
    join(cwd, "src", "index.ts"),
    "export default { interactionsPath: '/discord', fetch: (r, e) => { e.waitUntil(Promise.resolve()); return new Response('fn'); } };",
  );
  expect(fileURLToPath(target.runtime.module)).toBe(
    fileURLToPath(new URL("../src/index.ts", import.meta.url)),
  );
  const built = await buildDeployment(target, "src/index.ts", cwd);
  expect(built.interactionsPath).toBe("/discord");
  expect(
    await readFile(join(built.directory, "netlify.toml"), "utf8"),
  ).toContain('directory = "functions"');
  expect(
    await Bun.file(join(built.directory, "public", "index.html")).exists(),
  ).toBe(true);
  const fn = await import(
    pathToFileURL(join(built.directory, "functions/interactions.mjs")).href
  );
  expect(fn.config.path).toBe("/discord");
  const lifetimes: Promise<void>[] = [];
  const response = await fn.default(new Request("https://x/"), {
    waitUntil: (p: Promise<void>) => lifetimes.push(p),
  });
  expect(await response.text()).toBe("fn");
  expect(lifetimes).toHaveLength(1);
  expect(target.command({ prod: true })).toEqual([
    "netlify-cli",
    "deploy",
    "--prod",
  ]);
});

test.each([
  [
    '{"deploy_url":"https://abc--bot.netlify.app","url":"https://bot.example.com"}',
    "https://bot.example.com/interactions",
  ],
  [
    '{"deploy_url":"https://abc--bot.netlify.app","logs":"https://app.netlify.com/sites/bot/deploys/abc"}',
    "https://abc--bot.netlify.app/interactions",
  ],
  [
    "Build logs: https://app.netlify.com/sites/bot/deploys/abc\nWebsite URL: https://bot.example.com\nUnique deploy URL: https://abc--bot.netlify.app\n",
    "https://bot.example.com/interactions",
  ],
  [
    "Website draft URL: https://abc--bot.netlify.app\nWebsite URL: https://bot.netlify.app\n",
    "https://abc--bot.netlify.app/interactions",
  ],
  [
    "Production URL: <https://bot.example.com/>\nUnique deploy URL: <https://abc--bot.netlify.app>\n",
    "https://bot.example.com/interactions",
  ],
  [
    "╭──────────────────────╮\n│ Deployed draft to https://abc--bot.netlify.app │\n╰──────────────────────╯",
    "https://abc--bot.netlify.app/interactions",
  ],
])("finds the endpoint in %j", (output, endpoint) => {
  expect(deploymentEndpoint(target, output)).toBe(endpoint);
});

test("captured Netlify output without a URL falls back to the hint", async () => {
  const output = await readFile(
    new URL("./fixtures/netlify-27.20.0-no-url.txt", import.meta.url),
    "utf8",
  );
  expect(deploymentEndpoint(target, output)).toBeUndefined();
  expect(target.urlHint).toContain("netlify-cli status");
});

test("generates one scheduled function per task", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "discord0-netlify-"));
  roots.push(cwd);
  await mkdir(join(cwd, "src"));
  await writeFile(join(cwd, "package.json"), '{"name":"my-bot"}');
  const discord0 = fileURLToPath(import.meta.resolve("discord0"));
  const entry = (
    tasks: string,
  ) => `import { Discord } from ${JSON.stringify(discord0)};
    const app = new Discord();
    const record = (c) => { (globalThis.ran ??= []).push(c.task.name); };
    ${tasks}
    export default app;`;
  await writeFile(
    join(cwd, "src", "index.ts"),
    entry(`app.task("standup", "0 13 * * 1-5", record);
    app.task("cleanup", "*/30 * * * *", record);`),
  );
  const built = await buildDeployment(target, "src/index.ts", cwd);
  expect(built.notes[0]).toContain("30 seconds");
  const source = await readFile(
    join(built.directory, "functions/task-standup.mjs"),
    "utf8",
  );
  expect(source).toContain(
    'export const config = { schedule: "0 13 * * 1-5" };',
  );
  const ran: unknown[] = [];
  (globalThis as { ran?: unknown[] }).ran = ran;
  for (const name of ["standup", "cleanup"]) {
    const fn = await import(
      pathToFileURL(join(built.directory, `functions/task-${name}.mjs`)).href
    );
    expect(fn.config.schedule).toBe(
      name === "standup" ? "0 13 * * 1-5" : "*/30 * * * *",
    );
    const response = await fn.default(
      new Request("https://x/", {
        method: "POST",
        body: JSON.stringify({ next_run: "2026-11-23T13:00:00Z" }),
      }),
    );
    expect(response.status).toBe(204);
  }
  expect(ran).toEqual(["standup", "cleanup"]);
  // The interactions function keeps its path.
  const interactions = await import(
    pathToFileURL(join(built.directory, "functions/interactions.mjs")).href
  );
  expect(interactions.config).toEqual({ path: "/interactions" });

  // A removed task's scheduled function is deleted, so Netlify stops running it.
  await writeFile(
    join(cwd, "src", "index.ts"),
    entry(`app.task("standup", "0 13 * * 1-5", record);`),
  );
  await buildDeployment(target, "src/index.ts", cwd);
  expect(
    await Bun.file(
      join(built.directory, "functions/task-cleanup.mjs"),
    ).exists(),
  ).toBe(false);
  expect(
    await Bun.file(
      join(built.directory, "functions/task-standup.mjs"),
    ).exists(),
  ).toBe(true);
});

test("routes each webhook path to the interactions function", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "discord0-netlify-"));
  roots.push(cwd);
  await mkdir(join(cwd, "src"));
  await writeFile(join(cwd, "package.json"), '{"name":"my-bot"}');
  const discord0 = fileURLToPath(import.meta.resolve("discord0"));
  const entry = (
    path: string,
  ) => `import { Discord } from ${JSON.stringify(discord0)};
    export default new Discord().webhook(${JSON.stringify(path)}, { verify: false }, (c) => {
      c.waitUntil(Promise.resolve());
      return new Response("hook");
    });`;
  await writeFile(join(cwd, "src", "index.ts"), entry("/webhooks/github"));
  const built = await buildDeployment(target, "src/index.ts", cwd);
  const fn = await import(
    pathToFileURL(join(built.directory, "functions/interactions.mjs")).href
  );
  expect(fn.config).toEqual({ path: ["/interactions", "/webhooks/github"] });
  const lifetimes: Promise<void>[] = [];
  const response = await fn.default(
    new Request("https://bot.netlify.app/webhooks/github", { method: "POST" }),
    { waitUntil: (p: Promise<void>) => lifetimes.push(p) },
  );
  expect(await response.text()).toBe("hook");
  expect(lifetimes).toHaveLength(1);
  await writeFile(join(cwd, "src", "index.ts"), entry("/.netlify/hook"));
  await expect(buildDeployment(target, "src/index.ts", cwd)).rejects.toThrow(
    "under /.netlify",
  );
});
