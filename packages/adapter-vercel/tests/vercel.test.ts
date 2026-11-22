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
const { vercel } = await import("../src");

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

test("builds a Node function with a rewrite and an installed SDK", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "discord0-vercel-"));
  roots.push(cwd);
  await mkdir(join(cwd, "src"));
  await writeFile(join(cwd, "package.json"), '{"name":"my-bot"}');
  await writeFile(
    join(cwd, "src", "index.ts"),
    "export default { fetch: (r, e) => { e.waitUntil(Promise.resolve()); return new Response('fn'); } };",
  );
  expect(fileURLToPath(target.runtime.module)).toBe(
    fileURLToPath(new URL("../src/index.ts", import.meta.url)),
  );
  const built = await buildDeployment(target, "src/index.ts", cwd);
  expect(
    (await Bun.file(join(built.directory, "vercel.json")).json()).rewrites,
  ).toEqual([{ source: "/interactions", destination: "/api/interactions" }]);
  expect(
    (await Bun.file(join(built.directory, "package.json")).json()).dependencies,
  ).toHaveProperty("@vercel/functions");
  const code = await readFile(
    join(built.directory, "api/interactions.mjs"),
    "utf8",
  );
  expect(code).toContain('from "@vercel/functions"');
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
