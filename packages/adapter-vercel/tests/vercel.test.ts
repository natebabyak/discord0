import { afterEach, expect, mock, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { buildDeployment, deploymentEndpoint } from "discord0";

import adapter from "../src/adapter";

const target = adapter();

const lifetimes: Promise<unknown>[] = [];
mock.module("@vercel/functions", () => ({
  waitUntil: (promise: Promise<unknown>) => lifetimes.push(promise),
}));
const { defaultAutoDeferAfterMs, vercel } = await import("../src");

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true });
});

test("passes @vercel/functions waitUntil to the app", async () => {
  const request = new Request("https://bot.example/interactions");
  const completion = Promise.resolve();
  const response = await vercel({
    fetch(actual, execution) {
      expect(actual).toBe(request);
      execution!.waitUntil(completion);
      return new Response("ok");
    },
  }).fetch(request);
  expect(await response.text()).toBe("ok");
  expect(lifetimes).toContain(completion);
});

test("applies the host autoDefer default when the app left it unset", () => {
  expect(defaultAutoDeferAfterMs).toBe(1000);
  let seen: number | undefined;
  vercel({
    fetch: () => new Response("ok"),
    applyHostDefaults(defaults: { autoDeferAfterMs?: number }) {
      seen = defaults.autoDeferAfterMs;
    },
  } as Parameters<typeof vercel>[0] & {
    applyHostDefaults(defaults: { autoDeferAfterMs?: number }): void;
  });
  expect(seen).toBe(1000);
});

test("builds a Node function with a custom rewrite and an installed SDK", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "discord0-vercel-"));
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
    (await Bun.file(join(built.directory, "vercel.json")).json()).rewrites,
  ).toEqual([{ source: "/discord", destination: "/api/interactions" }]);
  expect(
    (await Bun.file(join(built.directory, "package.json")).json()).dependencies,
  ).toHaveProperty("@vercel/functions");
  expect(await readFile(join(built.directory, ".vercelignore"), "utf8")).toBe(
    "*.map\n.discord0-files.json\n",
  );
  const code = await readFile(
    join(built.directory, "api/interactions.mjs"),
    "utf8",
  );
  expect(code).toContain("@vercel/functions");
  expect(code).toContain("//# sourceMappingURL=interactions.mjs.map");
  expect(
    await Bun.file(join(built.directory, "api/interactions.mjs.map")).exists(),
  ).toBe(true);
  // Stand in for the SDK Vercel installs, without contacting Vercel.
  const sdk = join(built.directory, "node_modules", "@vercel", "functions");
  await mkdir(sdk, { recursive: true });
  await writeFile(
    join(sdk, "package.json"),
    '{"type":"module","exports":"./index.js"}',
  );
  await writeFile(
    join(sdk, "index.js"),
    "export const promises = []; export const waitUntil = p => promises.push(p);",
  );
  const fn = await import(
    pathToFileURL(join(built.directory, "api/interactions.mjs")).href
  );
  expect(await (await fn.default.fetch(new Request("https://x/"))).text()).toBe(
    "fn",
  );
  const installed = await import(pathToFileURL(join(sdk, "index.js")).href);
  expect(installed.promises).toHaveLength(1);
  expect(target.command({ prod: false })).toEqual(["vercel", "deploy"]);
  expect(target.command({ prod: true })).toEqual([
    "vercel",
    "deploy",
    "--prod",
  ]);
});

test.each([
  [
    '{"status":"ok","deployment":{"url":"https://bot-abc.vercel.app","productionUrl":"https://bot.example.com"}}',
    "https://bot.example.com/interactions",
  ],
  [
    '{"deployment":{"url":"https://bot-abc.vercel.app","productionUrl":null}}',
    "https://bot-abc.vercel.app/interactions",
  ],
  [
    "Inspect: https://vercel.com/team/bot/abc [2s]\n✅ Production: https://bot-abc-team.vercel.app [5s]\n🔗 Aliased: https://bot.example.com [5s]\n",
    "https://bot.example.com/interactions",
  ],
  [
    "https://bot-abc-team.vercel.app\nInspect: https://vercel.com/team/bot/abc [2s]\nPreview: https://bot-abc-team.vercel.app [5s]",
    "https://bot-abc-team.vercel.app/interactions",
  ],
  ["Deploy complete. No public URL available.", undefined],
])("finds the endpoint in %j", (output, endpoint) => {
  expect(deploymentEndpoint(target, output)).toBe(endpoint);
  expect(deploymentEndpoint(target, `\x1b[32m${output}\x1b[0m`)).toBe(endpoint);
});

test("writes a cron job per task, served by a route that checks CRON_SECRET", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "discord0-vercel-"));
  roots.push(cwd);
  await mkdir(join(cwd, "src"));
  await writeFile(join(cwd, "package.json"), '{"name":"my-bot"}');
  const discord0 = fileURLToPath(import.meta.resolve("discord0"));
  await writeFile(
    join(cwd, "src", "index.ts"),
    `import { Discord } from ${JSON.stringify(discord0)};
    const app = new Discord();
    const record = (c) => { (globalThis.ran ??= []).push(c.task.name); };
    app.task("standup", "0 13 * * 1-5", record);
    app.task("cleanup", "*/30 * * * *", record);
    export default app;`,
  );
  const built = await buildDeployment(target, "src/index.ts", cwd);
  const config = await Bun.file(join(built.directory, "vercel.json")).json();
  expect(config.crons).toEqual([
    { path: "/api/tasks?task=standup", schedule: "0 13 * * 1-5" },
    { path: "/api/tasks?task=cleanup", schedule: "*/30 * * * *" },
  ]);
  expect(built.notes).toHaveLength(2);
  expect(built.notes[1]).toStartWith("cleanup runs more than once a day");
  const sdk = join(built.directory, "node_modules", "@vercel", "functions");
  await mkdir(sdk, { recursive: true });
  await writeFile(
    join(sdk, "package.json"),
    '{"type":"module","exports":"./index.js"}',
  );
  await writeFile(join(sdk, "index.js"), "export const waitUntil = () => {};");
  const route = await import(
    pathToFileURL(join(built.directory, "api/tasks.mjs")).href
  );
  const ran: unknown[] = [];
  (globalThis as { ran?: unknown[] }).ran = ran;
  const call = (task: string, authorization?: string) =>
    route.default.fetch(
      new Request(`https://bot.example/api/tasks?task=${task}`, {
        headers: authorization ? { authorization } : {},
      }),
    );
  const previous = process.env.CRON_SECRET;
  try {
    delete process.env.CRON_SECRET;
    expect((await call("standup")).status).toBe(503);
    process.env.CRON_SECRET = "s3cret";
    expect((await call("standup")).status).toBe(401);
    expect((await call("standup", "Bearer wrong")).status).toBe(401);
    expect((await call("missing", "Bearer s3cret")).status).toBe(404);
    expect((await call("standup", "Bearer s3cret")).status).toBe(204);
  } finally {
    if (previous === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previous;
  }
  expect(ran).toEqual(["standup"]);

  // Without tasks, the crons and the route go away.
  await writeFile(
    join(cwd, "src", "index.ts"),
    "export default { fetch: () => new Response() };",
  );
  await buildDeployment(target, "src/index.ts", cwd);
  expect(
    (await Bun.file(join(built.directory, "vercel.json")).json()).crons,
  ).toEqual([]);
  expect(await Bun.file(join(built.directory, "api/tasks.mjs")).exists()).toBe(
    false,
  );
});

test("rewrites each webhook path to the interactions function", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "discord0-vercel-"));
  roots.push(cwd);
  await mkdir(join(cwd, "src"));
  await writeFile(join(cwd, "package.json"), '{"name":"my-bot"}');
  const discord0 = fileURLToPath(import.meta.resolve("discord0"));
  const entry = (
    path: string,
  ) => `import { Discord } from ${JSON.stringify(discord0)};
    export default new Discord().webhook(${JSON.stringify(path)}, { verify: false }, () => {});`;
  await writeFile(join(cwd, "src", "index.ts"), entry("/webhooks/github"));
  const built = await buildDeployment(target, "src/index.ts", cwd);
  expect(built.webhooks).toEqual([
    { path: "/webhooks/github", methods: ["POST"] },
  ]);
  expect(
    (await Bun.file(join(built.directory, "vercel.json")).json()).rewrites,
  ).toEqual([
    { source: "/interactions", destination: "/api/interactions" },
    { source: "/webhooks/github", destination: "/api/interactions" },
  ]);
  await writeFile(join(cwd, "src", "index.ts"), entry("/api/github"));
  await expect(buildDeployment(target, "src/index.ts", cwd)).rejects.toThrow(
    "under /api",
  );
});
