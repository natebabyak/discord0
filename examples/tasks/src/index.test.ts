import { beforeAll, expect, test } from "bun:test";

import { createTestClient } from "discord0/testing";

import app from "./index";

beforeAll(() => {
  process.env.STANDUP_CHANNEL_ID = "123456789012345678";
});

const client = createTestClient(app);

test("the standup reminder goes to the standup channel", async () => {
  const result = await client.runTask("standup", {
    scheduledTime: new Date("2026-11-23T12:45:00Z"), // a Monday
  });
  expect(result.messages).toEqual([
    {
      channelId: "123456789012345678",
      data: { content: "Standup in 15 minutes. Happy Monday!" },
    },
  ]);
});

test("Fridays add a quiet reminder about demos", async () => {
  const result = await client.runTask("standup", {
    scheduledTime: new Date("2026-11-27T12:45:00Z"),
  });
  expect(result.messages.map((message) => message.data)).toEqual([
    { content: "Standup in 15 minutes. Happy Friday!" },
    {
      content: "Post your demos in the thread before the weekend.",
      flags: 4096,
    },
  ]);
});

test("the task fails without a channel", async () => {
  const saved = process.env.STANDUP_CHANNEL_ID;
  delete process.env.STANDUP_CHANNEL_ID;
  try {
    await expect(client.runTask("standup")).rejects.toThrow(
      "Set STANDUP_CHANNEL_ID",
    );
  } finally {
    process.env.STANDUP_CHANNEL_ID = saved;
  }
});

test("/standup posts the reminder early and confirms privately", async () => {
  const result = await client.command("standup");
  expect(result.deferred).toBe(true);
  expect(result.ephemeral).toBe(true);
  expect(result.reply).toEqual({ content: "Posted the reminder." });
  // The task's message went out through the same fake REST client.
  expect(
    client.calls.filter(
      (call) => call.path === "/channels/123456789012345678/messages",
    ),
  ).not.toHaveLength(0);
});

test("the schedule is weekdays at 12:45 UTC", () => {
  expect(app.tasks).toEqual([
    { name: "standup", expression: "45 12 * * 1-5", timezone: "UTC" },
  ]);
});
