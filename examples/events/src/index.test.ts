import { beforeAll, beforeEach, expect, test } from "bun:test";

import type { DiscordEvent } from "discord0";
import { createTestClient, testIds } from "discord0/testing";

import app, { installCounts } from "./index";

const INSTALLS_CHANNEL = "111111111111111111";
const BILLING_CHANNEL = "222222222222222222";
const AUDIT_WEBHOOK =
  "https://discord.com/api/webhooks/333333333333333333/audit-token";

const client = createTestClient(app);

const sampleUser = {
  id: testIds.user,
  username: "maya",
  discriminator: "0",
  global_name: "Maya",
  avatar: null,
};

function collectWaitUntil() {
  const pending: Promise<void>[] = [];
  return {
    pending,
    waitUntil: (promise: Promise<void>) => void pending.push(promise),
  };
}

beforeAll(() => {
  process.env.INSTALLS_CHANNEL_ID = INSTALLS_CHANNEL;
  process.env.BILLING_CHANNEL_ID = BILLING_CHANNEL;
  process.env.AUDIT_WEBHOOK_URL = AUDIT_WEBHOOK;
});

beforeEach(() => {
  installCounts.guild = 0;
  installCounts.user = 0;
});

test("exposes the events endpoint path and subscribed event types", () => {
  expect(app.events).toEqual({
    path: "/events",
    types: [
      "APPLICATION_AUTHORIZED",
      "APPLICATION_DEAUTHORIZED",
      "ENTITLEMENT_CREATE",
      "ENTITLEMENT_DELETE",
    ],
  });
});

test("answers signed PING with 204 and rejects unsigned requests with 401", async () => {
  const ping = await client.sign(
    { version: 1, application_id: testIds.application, type: 0 },
    { path: "/events" },
  );
  const ok = await app.fetch(ping);
  expect(ok.status).toBe(204);

  const unsigned = await app.fetch(
    new Request("https://bot.example/events", {
      method: "POST",
      body: JSON.stringify({
        version: 1,
        application_id: testIds.application,
        type: 0,
      }),
    }),
  );
  expect(unsigned.status).toBe(401);
});

test("signed APPLICATION_AUTHORIZED runs both the main and sub-app handlers via waitUntil", async () => {
  const before = client.calls.length;
  const event = {
    version: 1,
    application_id: testIds.application,
    type: 1,
    event: {
      type: "APPLICATION_AUTHORIZED",
      timestamp: "2026-11-22T15:00:00.000Z",
      data: {
        integration_type: 0,
        user: sampleUser,
        scopes: ["applications.commands"],
        guild: {
          id: testIds.guild,
          name: "Discord0 HQ",
        },
      },
    },
  } satisfies DiscordEvent;

  const host = collectWaitUntil();
  const request = await client.sign(event, { path: "/events" });
  const response = await app.fetch(request, host);
  expect(response.status).toBe(204);
  await Promise.all(host.pending);

  expect(installCounts).toEqual({ guild: 1, user: 0 });
  expect(client.calls[before]).toMatchObject({
    method: "POST",
    path: `/channels/${INSTALLS_CHANNEL}/messages`,
    body: { content: "maya installed the app in **Discord0 HQ**." },
  });
});

test("dispatchEvent tests deauthorization and entitlement lifecycle handlers directly", async () => {
  // Attach the fake REST client once before calling dispatchEvent directly.
  await client.sign({}, { path: "/events" });
  const before = client.calls.length;

  await app.dispatchEvent({
    version: 1,
    application_id: testIds.application,
    type: 1,
    event: {
      type: "APPLICATION_DEAUTHORIZED",
      timestamp: "2026-11-22T16:30:00.000Z",
      data: { user: sampleUser },
    },
  });

  await app.dispatchEvent({
    version: 1,
    application_id: testIds.application,
    type: 1,
    event: {
      type: "ENTITLEMENT_CREATE",
      timestamp: "2026-11-22T17:00:00.000Z",
      data: {
        id: "400000000000000001",
        sku_id: "900000000000000001",
        application_id: testIds.application,
        user_id: sampleUser.id,
        type: 8,
        deleted: false,
        starts_at: "2026-11-22T17:00:00.000Z",
        ends_at: null,
      },
    },
  });

  await app.dispatchEvent({
    version: 1,
    application_id: testIds.application,
    type: 1,
    event: {
      type: "ENTITLEMENT_DELETE",
      timestamp: "2026-11-22T18:00:00.000Z",
      data: {
        id: "400000000000000001",
        sku_id: "900000000000000001",
        application_id: testIds.application,
        user_id: sampleUser.id,
        type: 8,
        deleted: true,
        starts_at: "2026-11-22T17:00:00.000Z",
        ends_at: "2026-11-22T18:00:00.000Z",
      },
    },
  });

  const sent = client.calls.slice(before);
  expect(sent.map((call) => [call.path, call.body])).toEqual([
    [
      "/webhooks/333333333333333333/audit-token",
      { content: "maya removed the app at 2026-11-22T16:30:00.000Z." },
    ],
    [
      `/channels/${BILLING_CHANNEL}/messages`,
      {
        content: `User <@${sampleUser.id}> activated SKU \`900000000000000001\`.`,
      },
    ],
    [
      `/channels/${BILLING_CHANNEL}/messages`,
      {
        content: `User <@${sampleUser.id}> ended SKU \`900000000000000001\`.`,
      },
    ],
  ]);
});
