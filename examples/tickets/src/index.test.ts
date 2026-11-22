import { beforeEach, expect, test } from "bun:test";

import {
  type APIInteraction,
  ApplicationCommandType,
  InteractionResponseType,
  InteractionType,
  MessageFlags,
} from "discord0";
import { createTestClient, testIds, testMessage } from "discord0/testing";

import app, { metrics } from "./index";
import { resetTickets } from "./store";
import { claimTicketId, noteModalId } from "./ui";

const client = createTestClient(app);

beforeEach(() => {
  resetTickets();
  metrics.started = 0;
  metrics.finished = 0;
  metrics.errors.length = 0;
});

test("/ticket open returns a Components v2 card and autocomplete filters topics", async () => {
  const auto = await client.autocomplete(
    "ticket open",
    { topic: "dep" },
    "topic",
  );
  expect(auto.choices).toEqual([{ name: "deployment", value: "deployment" }]);

  const opened = await client.command("ticket open", {
    topic: "deployment",
    priority: "urgent",
    summary: "Cloudflare deploy timed out",
  });
  expect(opened.status).toBe(200);
  expect(opened.reply?.flags).toBe(MessageFlags.IsComponentsV2);
  expect(JSON.stringify(opened.reply?.components)).toContain(
    "Ticket #1 — deployment",
  );
  expect(JSON.stringify(opened.reply?.components)).toContain(
    "Cloudflare deploy timed out",
  );
  expect(metrics.started).toBe(2);
  expect(metrics.finished).toBe(2);
});

test("buttons, select menu, and modal update the ticket card in place", async () => {
  await client.command("ticket open", {
    topic: "billing",
    summary: "Invoice question",
  });

  // Claim the ticket via a typed CustomId template.
  const claimed = await client.component(claimTicketId.id({ id: "1" }), {
    user: { id: "999", username: "agent" },
  });
  expect(claimed.response?.type).toBe(InteractionResponseType.UpdateMessage);
  expect(JSON.stringify(claimed.reply?.components)).toContain("<@999>");
  expect(JSON.stringify(claimed.reply?.components)).toContain("In Progress");

  // Open the note modal from the ticket card, then submit it.
  const openedModal = await client.component(noteModalId.id({ id: "1" }));
  expect(openedModal.modal?.custom_id).toBe("ticket-note:1");
  expect(openedModal.modal?.title).toBe("Add note to Ticket #1");

  const submitted = await client.modal(
    noteModalId.id({ id: "1" }),
    { note: "Verified Stripe customer ID." },
    { message: testMessage() },
  );
  expect(submitted.response?.type).toBe(InteractionResponseType.UpdateMessage);
  expect(JSON.stringify(submitted.reply?.components)).toContain(
    "Verified Stripe customer ID.",
  );
  expect(submitted.followUps).toEqual([
    {
      content: "Added note to Ticket #1.",
      flags: MessageFlags.Ephemeral,
    },
  ]);

  // Change status via the string select menu, then close via button.
  const updated = await client.component("ticket-status:1", {
    values: ["open"],
  });
  expect(JSON.stringify(updated.reply?.components)).toContain(
    "**Status:** Open",
  );

  const closed = await client.component("ticket-close:1");
  expect(JSON.stringify(closed.reply?.components)).toContain(
    "**Status:** Closed",
  );
});

test("nested subcommand group handles /ticket note add and /ticket note list", async () => {
  await client.command("ticket open", { topic: "onboarding" });

  const added = await client.command("ticket note add", {
    id: "1",
    body: "Sent welcome checklist",
  });
  expect(added.ephemeral).toBe(true);
  expect(added.reply?.content).toBe("Added note #1 to Ticket #1.");

  const listed = await client.command("ticket note list", { id: "1" });
  expect(listed.ephemeral).toBe(true);
  expect(listed.reply?.content).toContain("1. Sent welcome checklist");
});

test("context menus turn a message into a ticket and summarize a user's tickets", async () => {
  const targetMessage = testMessage({
    id: "555",
    content: "Webhook signature fails on retry",
    author: {
      id: "777",
      username: "alex",
      discriminator: "0",
      global_name: "Alex",
      avatar: null,
    },
  });

  const fromMessage = await client.send({
    id: "300000000000000001",
    application_id: testIds.application,
    type: InteractionType.ApplicationCommand,
    token: "context-msg-token",
    version: 1,
    app_permissions: "0",
    locale: "en-US",
    entitlements: [],
    authorizing_integration_owners: {},
    attachment_size_limit: 10_485_760,
    channel_id: testIds.channel,
    channel: { id: testIds.channel, type: 1 },
    user: targetMessage.author,
    data: {
      id: "300000000000000002",
      name: "Turn into Ticket",
      type: ApplicationCommandType.Message,
      target_id: targetMessage.id,
      resolved: { messages: { [targetMessage.id]: targetMessage } },
    },
  } as APIInteraction);
  expect(JSON.stringify(fromMessage.reply?.components)).toContain(
    "Webhook signature fails on retry",
  );

  const summary = await client.send({
    id: "300000000000000003",
    application_id: testIds.application,
    type: InteractionType.ApplicationCommand,
    token: "context-user-token",
    version: 1,
    app_permissions: "0",
    locale: "en-US",
    entitlements: [],
    authorizing_integration_owners: {},
    attachment_size_limit: 10_485_760,
    channel_id: testIds.channel,
    channel: { id: testIds.channel, type: 1 },
    user: targetMessage.author,
    data: {
      id: "300000000000000004",
      name: "Ticket Summary",
      type: ApplicationCommandType.User,
      target_id: targetMessage.author.id,
      resolved: { users: { [targetMessage.author.id]: targetMessage.author } },
    },
  } as APIInteraction);
  expect(summary.ephemeral).toBe(true);
  expect(summary.reply?.content).toBe("alex has 1 ticket(s): #1 (open).");
});

test("unknown interactions use the custom unavailable fallback message", async () => {
  const result = await client.component("legacy-button:99");
  expect(result.ephemeral).toBe(true);
  expect(result.reply?.content).toBe(
    "That ticket action is no longer available.",
  );
});
