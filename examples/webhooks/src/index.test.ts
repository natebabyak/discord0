import { beforeAll, expect, test } from "bun:test";

import { MessageFlags } from "discord0";
import { createTestClient } from "discord0/testing";

import app from "./index";

const GITHUB_SECRET = "test-github-secret";
const ALERTS_SECRET = "test-alerts-secret";
const CHANNEL_ID = "123456789012345678";
const DISCORD_WEBHOOK_URL =
  "https://discord.com/api/webhooks/987654321098765432/test-hook-token";

const client = createTestClient(app);

async function hmacHex(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(payload),
  );
  return Buffer.from(sig).toString("hex");
}

function collectWaitUntil() {
  const pending: Promise<void>[] = [];
  return {
    pending,
    waitUntil: (promise: Promise<void>) => void pending.push(promise),
  };
}

beforeAll(async () => {
  process.env.GITHUB_WEBHOOK_SECRET = GITHUB_SECRET;
  process.env.ALERTS_WEBHOOK_SECRET = ALERTS_SECRET;
  process.env.RELEASES_CHANNEL_ID = CHANNEL_ID;
  process.env.ALERTS_DISCORD_WEBHOOK_URL = DISCORD_WEBHOOK_URL;
  // Attach the test client's fake REST backend before webhook requests run.
  await client.sign({});
});

test("POST /webhooks/github verifies HMAC and posts release cards via waitUntil", async () => {
  const before = client.calls.length;
  const body = JSON.stringify({
    action: "published",
    repository: { full_name: "acme/discord0" },
    release: {
      tag_name: "v0.2.0",
      name: "Cohesive examples",
      html_url: "https://github.com/acme/discord0/releases/tag/v0.2.0",
    },
  });
  const host = collectWaitUntil();
  const response = await app.fetch(
    new Request("https://bot.example/webhooks/github", {
      method: "POST",
      body,
      headers: {
        "x-github-event": "release",
        "x-hub-signature-256": `sha256=${await hmacHex(GITHUB_SECRET, body)}`,
      },
    }),
    host,
  );
  expect(response.status).toBe(202);
  await Promise.all(host.pending);

  const call = client.calls[before];
  expect(call?.method).toBe("POST");
  expect(call?.path).toBe(`/channels/${CHANNEL_ID}/messages`);
  expect((call?.body as { flags?: number } | undefined)?.flags).toBe(
    MessageFlags.IsComponentsV2,
  );
  expect(JSON.stringify(call?.body)).toContain("acme/discord0 v0.2.0");
});

test("POST /webhooks/github rejects bad signatures with 401 and missing secrets with 503", async () => {
  const body = JSON.stringify({ ref: "refs/heads/main" });
  const bad = await app.fetch(
    new Request("https://bot.example/webhooks/github", {
      method: "POST",
      body,
      headers: {
        "x-github-event": "push",
        "x-hub-signature-256": `sha256=${await hmacHex("wrong-secret", body)}`,
      },
    }),
  );
  expect(bad.status).toBe(401);

  const saved = process.env.GITHUB_WEBHOOK_SECRET;
  delete process.env.GITHUB_WEBHOOK_SECRET;
  try {
    const unavailable = await app.fetch(
      new Request("https://bot.example/webhooks/github", {
        method: "POST",
        body,
        headers: { "x-hub-signature-256": "sha256=deadbeef" },
      }),
    );
    expect(unavailable.status).toBe(503);
  } finally {
    process.env.GITHUB_WEBHOOK_SECRET = saved;
  }
});

test("/webhooks/alerts answers GET probes and posts signed POST alerts via Discord webhook", async () => {
  const probe = await app.fetch(
    new Request("https://bot.example/webhooks/alerts", {
      method: "GET",
      headers: { authorization: `Bearer ${ALERTS_SECRET}` },
    }),
  );
  expect(probe.status).toBe(200);
  expect(await probe.text()).toBe("ok");

  const wrongMethod = await app.fetch(
    new Request("https://bot.example/webhooks/alerts", { method: "DELETE" }),
  );
  expect(wrongMethod.status).toBe(405);

  // Stale timestamps are rejected even when the signature matches.
  const staleTimestamp = String(Math.floor(Date.now() / 1000) - 600);
  const body = JSON.stringify({
    service: "api",
    severity: "outage",
    message: "Elevated 502 responses in us-east",
  });
  const stale = await app.fetch(
    new Request("https://bot.example/webhooks/alerts", {
      method: "POST",
      body,
      headers: {
        "x-alert-timestamp": staleTimestamp,
        "x-alert-signature": await hmacHex(
          ALERTS_SECRET,
          `${staleTimestamp}.${body}`,
        ),
      },
    }),
  );
  expect(stale.status).toBe(401);

  // A fresh timestamped signature posts through c.executeWebhook().
  const before = client.calls.length;
  const freshTimestamp = String(Math.floor(Date.now() / 1000));
  const host = collectWaitUntil();
  const accepted = await app.fetch(
    new Request("https://bot.example/webhooks/alerts", {
      method: "POST",
      body,
      headers: {
        "x-alert-timestamp": freshTimestamp,
        "x-alert-signature": await hmacHex(
          ALERTS_SECRET,
          `${freshTimestamp}.${body}`,
        ),
      },
    }),
    host,
  );
  expect(accepted.status).toBe(202);
  await Promise.all(host.pending);

  const call = client.calls[before];
  expect(call?.method).toBe("POST");
  expect(call?.path).toBe("/webhooks/987654321098765432/test-hook-token");
  expect(call?.body).toEqual({
    username: "Status Monitor",
    content: "[OUTAGE] **api**: Elevated 502 responses in us-east",
  });
});

test("/webhooks lists registered incoming routes", async () => {
  const result = await client.command("webhooks");
  expect(result.ephemeral).toBe(true);
  expect(result.reply?.content).toContain("`/webhooks/github` (POST)");
  expect(result.reply?.content).toContain("`/webhooks/alerts` (GET, POST)");
});
