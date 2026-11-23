import { expect, test } from "bun:test";

import { createTestClient } from "discord0/testing";

import app from "./index";

const client = createTestClient(app);

test("/roll returns a value within the requested range", async () => {
  const result = await client.command("roll", { sides: 6 });
  expect(result.ephemeral).toBe(false);
  const match = /^rolled \*\*(\d+)\*\* on a d6\.$/.exec(
    result.reply?.content ?? "",
  );
  expect(match).not.toBeNull();
  const value = Number(match![1]);
  expect(value).toBeGreaterThanOrEqual(1);
  expect(value).toBeLessThanOrEqual(6);
});

test("/roll supports an optional label and ephemeral reply", async () => {
  const result = await client.command("roll", {
    sides: 20,
    label: "Initiative",
    private: true,
  });
  expect(result.ephemeral).toBe(true);
  expect(result.reply?.content).toMatch(
    /^Initiative: rolled \*\*\d+\*\* on a d20\.$/,
  );
});
