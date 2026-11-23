import { expect, test } from "bun:test";

import {
  type APIInteraction,
  ApplicationCommandType,
  InteractionType,
} from "discord0";
import { createTestClient, testIds, testMessage } from "discord0/testing";

import app from "./index";

const client = createTestClient(app);

const targetUser = {
  id: "777000000000000001",
  username: "alex",
  discriminator: "0",
  global_name: "Alex",
  avatar: null,
};

test("User Info replies ephemerally with the target user's name and ID", async () => {
  const result = await client.send({
    id: "300000000000000001",
    application_id: testIds.application,
    type: InteractionType.ApplicationCommand,
    token: "user-context-token",
    version: 1,
    app_permissions: "0",
    locale: "en-US",
    entitlements: [],
    authorizing_integration_owners: {},
    attachment_size_limit: 10_485_760,
    channel_id: testIds.channel,
    channel: { id: testIds.channel, type: 1 },
    user: targetUser,
    data: {
      id: "300000000000000002",
      name: "User Info",
      type: ApplicationCommandType.User,
      target_id: targetUser.id,
      resolved: { users: { [targetUser.id]: targetUser } },
    },
  } as APIInteraction);

  expect(result.ephemeral).toBe(true);
  expect(result.reply?.content).toBe("**Alex** (`777000000000000001`)");
});

test("Word Count counts words and characters in the target message", async () => {
  const targetMessage = testMessage({
    id: "888000000000000001",
    content: "Hello serverless Discord bots",
    author: targetUser,
  });

  const result = await client.send({
    id: "300000000000000003",
    application_id: testIds.application,
    type: InteractionType.ApplicationCommand,
    token: "message-context-token",
    version: 1,
    app_permissions: "0",
    locale: "en-US",
    entitlements: [],
    authorizing_integration_owners: {},
    attachment_size_limit: 10_485_760,
    channel_id: testIds.channel,
    channel: { id: testIds.channel, type: 1 },
    user: targetUser,
    data: {
      id: "300000000000000004",
      name: "Word Count",
      type: ApplicationCommandType.Message,
      target_id: targetMessage.id,
      resolved: { messages: { [targetMessage.id]: targetMessage } },
    },
  } as APIInteraction);

  expect(result.ephemeral).toBe(true);
  expect(result.reply?.content).toBe("4 word(s), 29 character(s).");
});
