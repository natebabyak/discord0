import { expect, test } from "bun:test";

import { createTestClient } from "discord0/testing";

import app from "./index";

const client = createTestClient(app);

test("autocomplete filters topics by what the user has typed", async () => {
  const result = await client.autocomplete("docs", { topic: "web" }, "topic");
  expect(result.choices).toEqual([
    { name: "Webhooks", value: "guides/webhooks" },
  ]);
});

test("autocomplete returns all topics for an empty query", async () => {
  const result = await client.autocomplete("docs", { topic: "" }, "topic");
  expect(result.choices).toHaveLength(7);
});

test("/docs replies with the selected topic link", async () => {
  const result = await client.command("docs", { topic: "guides/testing" });
  expect(result.reply).toEqual({
    content: "**Testing**: https://discord0.dev/guides/testing",
  });
});

test("/docs handles an unknown topic cleanly", async () => {
  const result = await client.command("docs", { topic: "unknown" });
  expect(result.reply).toEqual({
    content: "No docs page found for `unknown`.",
  });
});
