import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { buildDeployment, type TaskApplication, type TaskData } from "discord0";

import { dueTasks, scheduleTasks, serve, tasksEnabled } from "../src";
import adapter from "../src/adapter";

const task = (
  expression: string,
  timezone = "UTC",
  name = expression,
): TaskData => ({ name, expression, timezone });
const due = (expression: string, iso: string, timezone?: string) =>
  dueTasks([task(expression, timezone)], new Date(iso)).length === 1;

test("matches schedules in each task's time zone", () => {
  expect(due("0 13 * * 1-5", "2026-11-23T13:00:30Z")).toBe(true); // Monday
  expect(due("0 13 * * 1-5", "2026-11-22T13:00:00Z")).toBe(false); // Sunday
  expect(due("0 13 * * 1-5", "2026-11-23T13:01:00Z")).toBe(false);
  expect(due("*/15 * * * *", "2026-11-23T13:45:00Z")).toBe(true);
  expect(due("*/15 * * * *", "2026-11-23T13:50:00Z")).toBe(false);
  expect(due("5/20 * * * *", "2026-11-23T13:45:00Z")).toBe(true);
  expect(due("0 0 1,15 * *", "2026-11-15T00:00:00Z")).toBe(true);
  expect(due("0 0 * 11 *", "2026-12-01T00:00:00Z")).toBe(false);
  // 9:00 in Toronto is 14:00 UTC in winter and 13:00 UTC in summer.
  expect(due("0 9 * * *", "2026-11-23T14:00:00Z", "America/Toronto")).toBe(
    true,
  );
  expect(due("0 9 * * *", "2026-07-01T13:00:00Z", "America/Toronto")).toBe(
    true,
  );
  expect(due("0 9 * * *", "2026-07-01T14:00:00Z", "America/Toronto")).toBe(
    false,
  );
  // Midnight Sunday in Tokyo is still Saturday in UTC.
  expect(due("0 0 * * 0", "2026-11-21T15:00:00Z", "Asia/Tokyo")).toBe(true);
});

test("two restricted day fields match when either does, as in POSIX cron", () => {
  // The 15th (a Sunday) or any Friday.
  expect(due("0 0 15 * 5", "2026-11-15T00:00:00Z")).toBe(true);
  expect(due("0 0 15 * 5", "2026-11-20T00:00:00Z")).toBe(true);
  expect(due("0 0 15 * 5", "2026-11-19T00:00:00Z")).toBe(false);
});

/** A scheduler on a fake clock; `advance` fires the pending timer. */
function harness(tasks: TaskData[], start: string) {
  let time = Date.parse(start);
  let pending: { run: () => void; at: number } | undefined;
  const runs: [string, string][] = [];
  const release = new Map<string, () => void>();
  const app: TaskApplication = {
    tasks,
    async runTask(name, options) {
      runs.push([name, options!.scheduledTime!.toISOString()]);
      if (name.startsWith("slow"))
        await new Promise<void>((resolve) => release.set(name, resolve));
      if (name.startsWith("fail")) throw new Error(`${name} failed`);
    },
  };
  const errors: string[] = [];
  const scheduler = scheduleTasks(app, {
    now: () => time,
    setTimeout: (run, ms) => {
      pending = { run, at: time + ms };
      return {};
    },
    clearTimeout: () => {
      pending = undefined;
    },
    onError: (error, failed) => errors.push(`${failed.name}: ${error}`),
  });
  return {
    runs,
    errors,
    release,
    scheduler,
    async advance(minutes = 1) {
      for (let i = 0; i < minutes && pending; i++) {
        const next = pending;
        time = next.at;
        next.run();
        await Bun.sleep(0);
      }
    },
  };
}

test("runs due tasks once per minute without overlapping a slow run", async () => {
  const h = harness(
    [task("* * * * *", "UTC", "slow"), task("*/2 * * * *", "UTC", "fail")],
    "2026-11-23T13:00:30Z",
  );
  await h.advance();
  expect(h.runs).toEqual([["slow", "2026-11-23T13:01:00.000Z"]]);
  await h.advance();
  // slow is still running at 13:02, so only fail starts.
  expect(h.runs.slice(1)).toEqual([["fail", "2026-11-23T13:02:00.000Z"]]);
  expect(h.errors).toEqual(["fail: Error: fail failed"]);
  let idle = false;
  const drained = h.scheduler.idle().then(() => (idle = true));
  await Bun.sleep(0);
  expect(idle).toBe(false);
  h.release.get("slow")!();
  await drained;
  await h.advance();
  expect(h.runs.at(-1)).toEqual(["slow", "2026-11-23T13:03:00.000Z"]);
  h.release.get("slow")!();
  h.scheduler.stop();
  await h.advance();
  expect(h.runs).toHaveLength(3);
});

test("a wall-clock minute repeated by daylight saving time runs once", async () => {
  // Toronto falls back from 2:00 EDT to 1:00 EST on 2026-11-01 (05:00 UTC).
  const h = harness(
    [task("30 1 * * *", "America/Toronto", "nightly")],
    "2026-11-01T05:29:30Z",
  );
  await h.advance(); // 1:30 EDT
  await h.advance(60); // through 1:30 EST
  expect(h.runs).toEqual([["nightly", "2026-11-01T05:30:00.000Z"]]);
});

test("serve() runs tasks in process unless turned off", async () => {
  expect(tasksEnabled(undefined)).toBe(true);
  expect(tasksEnabled("on")).toBe(true);
  for (const value of ["off", "OFF", "false", "0", " off "])
    expect(tasksEnabled(value)).toBe(false);
  const app = {
    fetch: () => new Response(),
    tasks: [task("* * * * *")],
    runTask: async () => {},
  };
  const log = console.log;
  const lines: string[] = [];
  console.log = (...args) => lines.push(args.join(" "));
  try {
    const on = await serve(app, { port: 0, signals: false });
    await on.close();
    const off = await serve(app, { port: 0, signals: false, tasks: false });
    await off.close();
  } finally {
    console.log = log;
  }
  expect(lines.filter((line) => line.includes("scheduled task"))).toEqual([
    "Running 1 scheduled task in this process; set DISCORD0_TASKS=off in other replicas",
  ]);
  expect(adapter().tasks?.timezones).toBe(true);
});

test("deploy builds a server that schedules tasks, in any time zone", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "discord0-node-"));
  try {
    await mkdir(join(cwd, "src"));
    await writeFile(join(cwd, "package.json"), '{"name":"my-bot"}');
    const discord0 = fileURLToPath(import.meta.resolve("discord0"));
    await writeFile(
      join(cwd, "src", "index.ts"),
      `import { Discord } from ${JSON.stringify(discord0)};
      export default new Discord().task(
        { name: "standup", expression: "0 9 * * 1-5", timezone: "America/Toronto" },
        () => {},
      );`,
    );
    const built = await buildDeployment(adapter(), "src/index.ts", cwd);
    expect(built.tasks).toEqual([
      {
        name: "standup",
        expression: "0 9 * * 1-5",
        timezone: "America/Toronto",
      },
    ]);
    expect(built.notes[0]).toContain("DISCORD0_TASKS=off");
    const code = await readFile(join(built.directory, "index.mjs"), "utf8");
    // Minified bundles rename locals; the env gate and linked map stay literal.
    expect(code).toContain("DISCORD0_TASKS");
    expect(code).toContain("//# sourceMappingURL=index.mjs.map");
    expect(
      await Bun.file(join(built.directory, "index.mjs.map")).exists(),
    ).toBe(true);
  } finally {
    await rm(cwd, { recursive: true });
  }
});
