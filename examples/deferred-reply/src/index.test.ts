import { expect, test } from "bun:test";

import { MessageFlags } from "discord0";
import { createTestClient } from "discord0/testing";

import app from "./index";

const client = createTestClient(app);

test("/summarize defers, edits the reply, and sends an ephemeral follow-up", async () => {
  const result = await client.command("summarize", {
    text: "one two three four",
  });

  expect(result.deferred).toBe(true);
  expect(result.ephemeral).toBe(false);
  expect(result.reply).toEqual({ content: "Processed 4 word(s)." });
  expect(result.edits).toEqual([{ content: "Processed 4 word(s)." }]);
  expect(result.followUps).toEqual([
    {
      content: "Done! Only you can see this confirmation.",
      flags: MessageFlags.Ephemeral,
    },
  ]);
});
