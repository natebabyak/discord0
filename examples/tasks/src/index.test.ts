import { expect, test } from "bun:test";

import { ValidationError } from "discord0";

import { createTasksApp } from ".";

test("runs the reminder task through REST", async () => {
  const requests: Request[] = [];
  const app = createTasksApp({
    token: "test",
    fetch: async (request) => {
      requests.push(request);
      return Response.json({ id: "message" });
    },
  });

  expect(app.tasks.get("reminder")).toMatchObject({
    expression: "0 9 * * 1-5",
    timezone: "America/Toronto",
  });
  await app.runTask("reminder", { channelId: "100000000000000001" });
  expect(new URL(requests[0]!.url).pathname).toBe(
    "/api/v10/channels/100000000000000001/messages",
  );
  expect(await requests[0]!.json()).toEqual({
    content: "Daily reminder: post your standup update.",
  });

  await expect(app.runTask("reminder", {})).rejects.toBeInstanceOf(
    ValidationError,
  );
  expect(requests).toHaveLength(1);
});
