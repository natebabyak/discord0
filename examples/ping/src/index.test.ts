import { expect, test } from "bun:test";

import { createTestClient } from "discord0/testing";

import app from "./index";

const client = createTestClient(app);

test("/ping replies with Pong!", async () => {
  const result = await client.command("ping");
  expect(result.status).toBe(200);
  expect(result.errors).toEqual([]);
  expect(result.reply).toEqual({ content: "Pong!" });
});
