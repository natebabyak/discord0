import { expect, test } from "bun:test";

import { createTestClient } from "discord0/testing";

import app from "./index";

const client = createTestClient(app);

test("/math add sums two numbers", async () => {
  const result = await client.command("math add", { a: 2, b: 3 });
  expect(result.reply).toEqual({ content: "2 + 3 = 5" });
});

test("/math multiply multiplies two numbers", async () => {
  const result = await client.command("math multiply", { a: 4, b: 5 });
  expect(result.reply).toEqual({ content: "4 × 5 = 20" });
});
