import type { StandardSchemaV1 } from "@standard-schema/spec";
import {
  type APIChatInputApplicationCommandInteraction,
  type APIMessage,
  type APIUser,
  ApplicationCommandType,
  ChannelType,
  InteractionType,
  Locale,
  MessageType,
} from "discord-api-types/v10";

export const user: APIUser = {
  id: "100000000000000001",
  username: "test",
  discriminator: "0",
  global_name: "Test",
  avatar: null,
};
export const channel = {
  id: "100000000000000004",
  type: ChannelType.GuildText as const,
};
export const base = {
  id: "100000000000000002",
  application_id: "100000000000000003",
  token: "interaction-token",
  version: 1 as const,
  app_permissions: "0",
  locale: Locale.EnglishUS,
  entitlements: [],
  authorizing_integration_owners: {},
  attachment_size_limit: 10_485_760,
  user,
  channel,
  channel_id: channel.id,
};
export const originalMessage: APIMessage = {
  id: "100000000000000005",
  channel_id: channel.id,
  author: user,
  content: "original",
  timestamp: "2026-10-26T00:00:00Z",
  edited_timestamp: null,
  tts: false,
  mention_everyone: false,
  mentions: [],
  mention_roles: [],
  attachments: [],
  embeds: [],
  pinned: false,
  type: MessageType.Default,
};
export function slash(
  name = "ping",
  options: APIChatInputApplicationCommandInteraction["data"]["options"] = [],
): APIChatInputApplicationCommandInteraction {
  return {
    ...base,
    type: InteractionType.ApplicationCommand,
    data: {
      id: "100000000000000006",
      type: ApplicationCommandType.ChatInput,
      name,
      options,
    },
  };
}
export const countSchema: StandardSchemaV1<unknown, { count: number }> = {
  "~standard": {
    version: 1,
    vendor: "test",
    validate: async (input) => {
      if (
        typeof input === "object" &&
        input !== null &&
        "count" in input &&
        typeof input.count === "string" &&
        /^\d+$/.test(input.count)
      ) {
        return { value: { count: Number(input.count) } };
      }
      return {
        issues: [
          { message: "count must be a numeric string", path: ["count"] },
        ],
      };
    },
  },
};
export function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
