import { expect, test } from "bun:test";

import { createTestClient } from "discord0/testing";

import app from "./index";

const client = createTestClient(app);

test("/greet replies with a button", async () => {
  const result = await client.command("greet", { name: "Ada" });
  expect(result.status).toBe(200);
  expect(result.reply?.content).toBe("Hello, Ada!");
});

test("clicking the wave button updates the message", async () => {
  const result = await client.component("wave:Ada");
  expect(result.status).toBe(200);
  expect(result.reply).toEqual({ content: "Waved back at Ada!" });
});

test("/slow defers and edits the reply", async () => {
  const result = await client.command("slow");
  expect(result.deferred).toBe(true);
  expect(result.edits).toEqual([{ content: "Finished!" }]);
});
