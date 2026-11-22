import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  buildDeployment,
  deploymentEndpoint,
  type FetchApplication,
} from "discord0";

import { cloudflare } from "../src";
import adapter from "../src/adapter";

const target = adapter();

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true });
});

test("forwards requests, bindings, and the invocation's waitUntil", async () => {
  const request = new Request("https://bot.example/interactions");
  const response = new Response("ok");
  const completion = Promise.resolve();
  const app: FetchApplication = {
    fetch(actual, execution) {
      expect(this).toBe(app);
      expect(actual).toBe(request);
      execution!.waitUntil(completion);
      return response;
    },
  };
  const bindings = { DISCORD_PUBLIC_KEY: "key" };
  for (const worker of [
    cloudflare(app),
    cloudflare((env: typeof bindings) => {
      expect(env).toBe(bindings);
      return app;
    }),
  ]) {
    const promises: Promise<void>[] = [];
    const context = {
      waitUntil(promise: Promise<void>) {
        expect(this).toBe(context);
        promises.push(promise);
      },
    };
    expect(await worker.fetch(request, bindings, context)).toBe(response);
    expect(promises).toEqual([completion]);
  }
});

test("builds a module Worker with nodejs_compat", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "discord0-cloudflare-"));
  roots.push(cwd);
  await mkdir(join(cwd, "src"));
  await writeFile(join(cwd, "package.json"), '{"name":"my-bot"}');
  await writeFile(
    join(cwd, "src", "index.ts"),
    "export default { fetch: (r, e) => { e.waitUntil(Promise.resolve()); return new Response('worker'); } };",
  );
  expect(fileURLToPath(target.runtime.module)).toBe(
    fileURLToPath(new URL("../src/index.ts", import.meta.url)),
  );
  const built = await buildDeployment(target, "src/index.ts", cwd);
  const config = await Bun.file(join(built.directory, "wrangler.json")).json();
  expect(config).toMatchObject({
    name: "my-bot",
    main: "worker.mjs",
    compatibility_flags: ["nodejs_compat"],
  });
  const worker = await import(
    pathToFileURL(join(built.directory, "worker.mjs")).href
  );
  const lifetimes: Promise<void>[] = [];
  const response = await worker.default.fetch(
    new Request("https://x/"),
    {},
    { waitUntil: (p: Promise<void>) => lifetimes.push(p) },
  );
  expect(await response.text()).toBe("worker");
  expect(lifetimes).toHaveLength(1);
  expect(target.command({ prod: true })).toEqual(["wrangler", "deploy"]);
});

test("finds the workers.dev URL in captured Wrangler output", async () => {
  // Captured on Nov 17, 2026 from a packed starter; claim credentials omitted.
  const output = await readFile(
    new URL("./fixtures/wrangler-4.164.0.txt", import.meta.url),
    "utf8",
  );
  expect(deploymentEndpoint(target, output)).toBe(
    "https://nat183-verification.internal-form-712.workers.dev/interactions",
  );
  expect(
    deploymentEndpoint(
      target,
      "Read https://developers.cloudflare.com/workers/\n  https://test-bot.example.workers.dev\n",
    ),
  ).toBe("https://test-bot.example.workers.dev/interactions");
  expect(deploymentEndpoint(target, "Docs: https://example.com")).toBe(
    undefined,
  );
});

/** A project whose app records each task run in globalThis.ran. */
async function taskProject(tasks: string) {
  const cwd = await mkdtemp(join(tmpdir(), "discord0-cloudflare-"));
  roots.push(cwd);
  await mkdir(join(cwd, "src"));
  await writeFile(join(cwd, "package.json"), '{"name":"my-bot"}');
  const discord0 = fileURLToPath(import.meta.resolve("discord0"));
  await writeFile(
    join(cwd, "src", "index.ts"),
    `import { Discord } from ${JSON.stringify(discord0)};
    const app = new Discord();
    const record = (c) => { (globalThis.ran ??= []).push([c.task.name, c.scheduledTime.toISOString()]); };
    ${tasks}
    export default app;`,
  );
  return cwd;
}

test("writes Cron Triggers and runs every task on the trigger that fired", async () => {
  const cwd = await taskProject(`
    app.task("standup", "0 13 * * 1-5", record);
    app.task("digest", "0 13 * * 1-5", record);
    app.task("cleanup", "*/30 * * * *", record);
  `);
  const built = await buildDeployment(target, "src/index.ts", cwd);
  const config = await Bun.file(join(built.directory, "wrangler.json")).json();
  expect(config.triggers).toEqual({ crons: ["0 13 * * 1-5", "*/30 * * * *"] });
  expect(built.notes[0]).toStartWith("2 Cron Triggers.");
  const worker = await import(
    pathToFileURL(join(built.directory, "worker.mjs")).href
  );
  const ran: unknown[] = [];
  (globalThis as { ran?: unknown[] }).ran = ran;
  const scheduledTime = Date.UTC(2026, 10, 23, 13);
  await worker.default.scheduled({ cron: "0 13 * * 1-5", scheduledTime }, {});
  expect(ran).toEqual([
    ["standup", "2026-11-23T13:00:00.000Z"],
    ["digest", "2026-11-23T13:00:00.000Z"],
  ]);
  await expect(
    worker.default.scheduled({ cron: "0 0 * * *", scheduledTime }, {}),
  ).rejects.toThrow('No scheduled task matches the Cron Trigger "0 0 * * *"');

  // With no tasks, the triggers are cleared on the next deploy.
  const empty = await taskProject("");
  const cleared = await buildDeployment(target, "src/index.ts", empty);
  expect(
    (await Bun.file(join(cleared.directory, "wrangler.json")).json()).triggers,
  ).toEqual({ crons: [] });
});

test("scheduled() runs every matching task even when one fails", async () => {
  const ran: string[] = [];
  const app = {
    fetch: () => new Response(),
    tasks: ["a", "b", "c"].map((name) => ({
      name,
      expression: "0 * * * *",
      timezone: "UTC",
    })),
    async runTask(name: string) {
      ran.push(name);
      if (name !== "b") throw new Error(`${name} failed`);
    },
  };
  const error = await cloudflare(app)
    .scheduled({ cron: "0  *  * * *", scheduledTime: 0 }, {})
    .catch((error: unknown) => error);
  expect(ran).toEqual(["a", "b", "c"]);
  expect(error).toBeInstanceOf(AggregateError);
  expect((error as AggregateError).errors.map(String)).toEqual([
    "Error: a failed",
    "Error: c failed",
  ]);
});

test("rejects tasks outside UTC, since Cron Triggers run in UTC", async () => {
  const cwd = await taskProject(
    `app.task({ name: "standup", expression: "0 9 * * *", timezone: "America/Toronto" }, record);`,
  );
  await expect(buildDeployment(target, "src/index.ts", cwd)).rejects.toThrow(
    "cloudflare schedules in UTC only",
  );
});
