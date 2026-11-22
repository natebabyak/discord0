import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { buildDeployment, type TaskApplication } from "discord0";

import { scheduleTasks, serve, tasksEnabled } from "../src";
import adapter from "../src/adapter";

const cron = Bun.cron;
afterEach(() => {
  (Bun as { cron: unknown }).cron = cron;
});

/** Replaces Bun.cron with a recorder whose jobs the test fires by hand. */
function fakeCron() {
  const jobs: {
    expression: string;
    fire: () => unknown;
    tz?: string;
    stopped: boolean;
    unref: boolean;
  }[] = [];
  (Bun as { cron: unknown }).cron = ((
    expression: string,
    handler: () => unknown,
    options?: { tz?: string },
  ) => {
    const job = {
      expression,
      fire: handler,
      tz: options?.tz,
      stopped: false,
      unref: false,
    };
    jobs.push(job);
    return {
      stop: () => {
        job.stopped = true;
      },
      unref: () => {
        job.unref = true;
      },
      ref: () => {},
    };
  }) as unknown as typeof Bun.cron;
  return jobs;
}

test("schedules each task with Bun.cron in its time zone", async () => {
  const jobs = fakeCron();
  const ran: string[] = [];
  const errors: string[] = [];
  let release: () => void = () => {};
  const app: TaskApplication = {
    tasks: [
      {
        name: "standup",
        expression: "0 9 * * 1-5",
        timezone: "America/Toronto",
      },
      { name: "broken", expression: "0 3 * * *", timezone: "UTC" },
    ],
    async runTask(name) {
      ran.push(name);
      if (name === "broken") throw new Error("boom");
      await new Promise<void>((resolve) => (release = resolve));
    },
  };
  const scheduler = scheduleTasks(app, {
    onError: (error, name) => errors.push(`${name}: ${error}`),
  });
  expect(
    jobs.map(({ expression, tz, unref }) => [expression, tz, unref]),
  ).toEqual([
    ["0 9 * * 1-5", "America/Toronto", true],
    ["0 3 * * *", "UTC", true],
  ]);
  // Bun waits on the returned promise before scheduling the next run.
  const standup = jobs[0]!.fire() as Promise<void>;
  await jobs[1]!.fire();
  expect(errors).toEqual(["broken: Error: boom"]);
  let idle = false;
  const drained = scheduler.idle().then(() => (idle = true));
  await Bun.sleep(0);
  expect(idle).toBe(false);
  release();
  await Promise.all([standup, drained]);
  expect(ran).toEqual(["standup", "broken"]);
  scheduler.stop();
  expect(jobs.every((job) => job.stopped)).toBe(true);
});

test("Bun.cron accepts the expressions and zones tasks allow", () => {
  const job = Bun.cron("*/15 0-23/2 1,15 1-12 0-6", () => {}, {
    tz: "America/Toronto",
  });
  job.stop();
});

test("serve() runs tasks in process unless turned off", async () => {
  const jobs = fakeCron();
  expect(tasksEnabled("off")).toBe(false);
  expect(tasksEnabled(undefined)).toBe(true);
  const app = {
    fetch: () => new Response(),
    tasks: [{ name: "a", expression: "* * * * *", timezone: "UTC" }],
    runTask: async () => {},
  };
  const log = console.log;
  console.log = () => {};
  try {
    const on = await serve(app, { port: 0, signals: false });
    await on.close();
    expect(jobs).toHaveLength(1);
    expect(jobs[0]!.stopped).toBe(true);
    const off = await serve(app, { port: 0, signals: false, tasks: false });
    await off.close();
    expect(jobs).toHaveLength(1);
  } finally {
    console.log = log;
  }
  expect(adapter().tasks?.timezones).toBe(true);
});

test("deploy builds a server that schedules tasks, in any time zone", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "discord0-bun-"));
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
    expect(await readFile(join(built.directory, "index.js"), "utf8")).toContain(
      "Bun.cron",
    );
  } finally {
    await rm(cwd, { recursive: true });
  }
});
