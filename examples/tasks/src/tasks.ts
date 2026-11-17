import type { StandardSchemaV1 } from "@standard-schema/spec";
import { createTask } from "discord0";

interface Reminder {
  channelId: string;
  content: string;
}

// Any Standard Schema v1 library (Zod, Valibot, ArkType) works here.
const reminderSchema: StandardSchemaV1<unknown, Reminder> = {
  "~standard": {
    version: 1,
    vendor: "example",
    validate: (input) => {
      if (
        typeof input === "object" &&
        input !== null &&
        "channelId" in input &&
        typeof input.channelId === "string" &&
        /^\d+$/.test(input.channelId)
      ) {
        const content =
          "content" in input && typeof input.content === "string"
            ? input.content
            : "Daily reminder: post your standup update.";
        return { value: { channelId: input.channelId, content } };
      }
      return { issues: [{ message: "Expected a numeric channelId" }] };
    },
  },
};

export const reminder = createTask({
  expression: "0 9 * * 1-5",
  timezone: "America/Toronto",
})
  .validator(reminderSchema)
  .handler(async ({ input, ctx }) => {
    // Failed requests throw DiscordAPIError, which runTask propagates.
    await ctx.rest.POST("/channels/{channel_id}/messages", {
      params: { path: { channel_id: input.channelId } },
      body: { content: input.content },
    });
  });
