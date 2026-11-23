import { expect, test } from "bun:test";

import { InteractionResponseType } from "discord0";
import { createTestClient } from "discord0/testing";

import app, { counterButton } from "./index";

const client = createTestClient(app);

test("/counter starts at 0 with three buttons", async () => {
  const result = await client.command("counter");
  expect(result.reply?.content).toBe("Count: **0**");
  expect(result.reply?.components).toHaveLength(1);
});

test("clicking +1, -1, and Reset updates the message in place", async () => {
  const incremented = await client.component(
    counterButton.id({ action: "inc", count: "0" }),
  );
  expect(incremented.response?.type).toBe(
    InteractionResponseType.UpdateMessage,
  );
  expect(incremented.reply?.content).toBe("Count: **1**");

  const decremented = await client.component(
    counterButton.id({ action: "dec", count: "1" }),
  );
  expect(decremented.reply?.content).toBe("Count: **0**");

  const reset = await client.component(
    counterButton.id({ action: "reset", count: "5" }),
  );
  expect(reset.reply?.content).toBe("Count: **0**");
});
