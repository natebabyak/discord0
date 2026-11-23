import { expect, test } from "bun:test";

import { createTestClient } from "discord0/testing";

import app from "./index";

const client = createTestClient(app);

test("/feedback opens the feedback modal", async () => {
  const result = await client.command("feedback");
  expect(result.modal?.custom_id).toBe("feedback");
  expect(result.modal?.title).toBe("Send feedback");
  expect(result.modal?.components).toHaveLength(2);
});

test("submitting the modal replies ephemerally with the fields", async () => {
  const result = await client.modal("feedback", {
    subject: "Dark mode",
    details: "Looks great on mobile.",
  });
  expect(result.ephemeral).toBe(true);
  expect(result.reply?.content).toBe(
    "Thanks for the feedback!\n**Dark mode**\nLooks great on mobile.",
  );
});
