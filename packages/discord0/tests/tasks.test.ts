import { expect, test } from "bun:test";

import { Discord, TaskContext } from "../src";
import { createREST } from "../src/rest/create-rest";
import { restKey } from "../src/rest/internal";
import { parseCron } from "../src/tasks/cron";
import { channel, originalMessage } from "./fixtures";

const noop = () => {};

test("registers tasks with a five-field schedule and a UTC default", () => {
  const app = new Discord()
    .task("standup", "0  13 * *   1-5", noop)
    .task(
      { name: "digest", expression: "30 9 1 * *", timezone: "America/Toronto" },
      noop,
    );
  expect(app.tasks).toEqual([
    { name: "standup", expression: "0 13 * * 1-5", timezone: "UTC" },
    { name: "digest", expression: "30 9 1 * *", timezone: "America/Toronto" },
  ]);
  // A copy: changing it changes nothing registered.
  app.tasks.pop();
  expect(app.tasks).toHaveLength(2);
});

test("accepts only the cron syntax every host shares", () => {
  for (const expression of [
    "* * * * *",
    "*/15 0-23/2 1,15 1-12 0-6",
    "5/10 * * * *",
    "0 0 31 12 6",
  ])
    expect(parseCron(expression)).toBe(expression);
  for (const expression of [
    "* * * *",
    "* * * * * *",
    "60 * * * *",
    "* 24 * * *",
    "* * 0 * *",
    "* * * 13 *",
    "* * * * 7",
    "* * * * MON",
    "* * * JAN *",
    "@daily",
    "0 0 L * *",
    "0 0 ? * 1",
    "10-5 * * * *",
    "*/0 * * * *",
    "1,,2 * * * *",
  ])
    expect(() => parseCron(expression)).toThrow("[INVALID_CRON]");
});

test("rejects bad names, time zones, handlers, and duplicates", () => {
  const app = new Discord().task("ok", "* * * * *", noop);
  for (const name of ["", "Has Caps", "has space", "-lead", "a".repeat(65)])
    expect(() => app.task(name, "* * * * *", noop)).toThrow("task name");
  expect(() =>
    app.task(
      { name: "tz", expression: "* * * * *", timezone: "Mars/Base" },
      noop,
    ),
  ).toThrow("Unknown time zone");
  expect(() => app.task("nohandler", "* * * * *", undefined as never)).toThrow(
    "needs a handler",
  );
  expect(() => app.task("ok", "0 * * * *", noop)).toThrow("Duplicate task: ok");
  expect(app.tasks.map((task) => task.name)).toEqual(["ok"]);
});

test("runTask passes the schedule and time, and propagates failures", async () => {
  const seen: TaskContext[] = [];
  const app = new Discord()
    .task("report", "0 9 * * *", (c) => {
      seen.push(c);
    })
    .task("broken", "0 9 * * *", async () => {
      throw new Error("boom");
    });
  const scheduledTime = new Date("2026-11-22T09:00:00Z");
  await app.runTask("report", { scheduledTime });
  expect(seen[0]).toBeInstanceOf(TaskContext);
  expect(seen[0]!.task).toEqual({
    name: "report",
    expression: "0 9 * * *",
    timezone: "UTC",
  });
  expect(seen[0]!.scheduledTime).toBe(scheduledTime);
  const before = Date.now();
  await app.runTask("report");
  expect(seen[1]!.scheduledTime.getTime()).toBeGreaterThanOrEqual(before);
  await expect(app.runTask("broken")).rejects.toThrow("boom");
  await expect(app.runTask("missing")).rejects.toThrow("Unknown task: missing");
});

test("c.send posts a message as the bot", async () => {
  const requests: Request[] = [];
  const app = new Discord({
    [restKey]: createREST({
      token: "bot-token",
      fetch: async (request) => {
        requests.push(request);
        return Response.json(originalMessage);
      },
    }),
  }).task("remind", "0 9 * * *", async (c) => {
    const sent: unknown = await c.send(channel.id, "Standup time");
    expect(sent).toEqual(originalMessage);
    await c.send(channel.id, { content: "Again", flags: 4096 });
  });
  await app.runTask("remind");
  expect(requests.map((request) => request.url)).toEqual([
    `https://discord.com/api/v10/channels/${channel.id}/messages`,
    `https://discord.com/api/v10/channels/${channel.id}/messages`,
  ]);
  expect(requests[0]!.headers.get("authorization")).toBe("Bot bot-token");
  expect(await requests[0]!.json()).toEqual({ content: "Standup time" });
  expect(await requests[1]!.json()).toEqual({ content: "Again", flags: 4096 });
});

test("mounted sub-apps contribute their tasks, which must not collide", async () => {
  const ran: string[] = [];
  const reminders = new Discord()
    .command("list", "List reminders", () => "none")
    .task("remind", "0 9 * * *", () => {
      ran.push("remind");
    });
  const jobs = new Discord().task("purge", "0 4 * * *", noop);
  const app = new Discord()
    .task("cleanup", "0 3 * * *", noop)
    .route("reminders", "Reminders", reminders)
    .route(jobs);
  expect(app.tasks.map((task) => task.name)).toEqual([
    "cleanup",
    "remind",
    "purge",
  ]);
  await app.runTask("remind");
  expect(ran).toEqual(["remind"]);
  expect(() => reminders.task("late", "* * * * *", noop)).toThrow("sealed");

  const clash = new Discord().task("cleanup", "0 4 * * *", noop);
  const other = new Discord().command("x", "X", () => "x");
  const host = new Discord().task("cleanup", "0 3 * * *", noop).route(other);
  expect(() => host.route(clash)).toThrow("Duplicate task: cleanup");
  // A failed mount adds nothing.
  expect(host.tasks).toHaveLength(1);
  expect(host.commands.map((command) => command.name)).toEqual(["x"]);
});
