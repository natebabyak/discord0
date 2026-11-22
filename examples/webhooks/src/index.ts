import {
  ButtonStyle,
  createActionRow,
  createButton,
  createComponentMessage,
  createContainer,
  createTextDisplay,
  Discord,
  verifyHmac,
  type WebhookVerifier,
} from "discord0";

interface GitHubPush {
  ref: string;
  repository: { full_name: string };
  pusher: { name: string };
  commits: { id: string; message: string }[];
}

interface GitHubRelease {
  action: string;
  repository: { full_name: string };
  release: { tag_name: string; name?: string; html_url: string };
}

interface StatusAlert {
  service: string;
  severity: "degraded" | "outage" | "resolved";
  message: string;
}

const MAX_ALERT_AGE_SECONDS = 300;

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name}`);
  return value;
}

/**
 * Custom verifier for a service that checks endpoint health with a bearer-authed
 * GET and signs POST bodies as `<unix-timestamp>.<raw-body>` (similar to Stripe).
 */
const verifyAlertRequest: WebhookVerifier = async (request) => {
  const secret = process.env.ALERTS_WEBHOOK_SECRET;
  if (!secret)
    return new Response("ALERTS_WEBHOOK_SECRET is not set", { status: 503 });

  if (request.method === "GET")
    return request.headers.get("authorization") === `Bearer ${secret}`;

  const timestamp = request.headers.get("x-alert-timestamp");
  const signature = request.headers.get("x-alert-signature");
  if (!timestamp || !signature || !/^(?:[0-9a-f]{2})+$/i.test(signature))
    return false;

  const ageSeconds = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(ageSeconds) || ageSeconds > MAX_ALERT_AGE_SECONDS)
    return false;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const pairs = signature.match(/../g);
  if (!pairs) return false;
  const sigBytes = Uint8Array.from(pairs, (byte) => Number.parseInt(byte, 16));
  const signedPayload = new TextEncoder().encode(
    `${timestamp}.${request.text()}`,
  );
  return crypto.subtle.verify("HMAC", key, sigBytes, signedPayload);
};

const app = new Discord();

// GitHub webhooks verified with the built-in constant-time HMAC helper.
app.webhook(
  "/webhooks/github",
  {
    verify: verifyHmac({
      secret: () => process.env.GITHUB_WEBHOOK_SECRET,
      header: "x-hub-signature-256",
      prefix: "sha256=",
    }),
  },
  (c) => {
    const event = c.headers.get("x-github-event");
    if (event === "release") {
      const payload = c.json<GitHubRelease>();
      if (payload.action !== "published") return;
      const card = createComponentMessage([
        createContainer(
          [
            createTextDisplay(
              `### ${payload.repository.full_name} ${payload.release.tag_name}`,
            ),
            createTextDisplay(
              payload.release.name || "A new release was published.",
            ),
            createActionRow([
              createButton({
                style: ButtonStyle.Link,
                label: "View release",
                url: payload.release.html_url,
              }),
            ]),
          ],
          { accent_color: 0x57f287 },
        ),
      ]);
      c.waitUntil(c.send(requiredEnv("RELEASES_CHANNEL_ID"), card));
      return new Response(null, { status: 202 });
    }

    if (event === "push") {
      const payload = c.json<GitHubPush>();
      const branch = payload.ref.replace(/^refs\/heads\//, "");
      const count = payload.commits.length;
      const summary = `${payload.pusher.name} pushed ${count} commit(s) to \`${branch}\` in **${payload.repository.full_name}**.`;
      c.waitUntil(c.send(requiredEnv("RELEASES_CHANNEL_ID"), summary));
      return new Response(null, { status: 202 });
    }

    // Returning nothing answers 204 No Content for unhandled event types.
    return;
  },
);

// Outside status alerts: GET health check + timestamp-signed POST via a Discord webhook URL.
app.webhook(
  {
    path: "/webhooks/alerts",
    methods: ["GET", "POST"],
    verify: verifyAlertRequest,
  },
  (c) => {
    if (c.method === "GET") return new Response("ok", { status: 200 });

    const alert = c.json<StatusAlert>();
    const prefix =
      alert.severity === "outage"
        ? "[OUTAGE]"
        : alert.severity === "degraded"
          ? "[DEGRADED]"
          : "[RESOLVED]";

    c.waitUntil(
      c.executeWebhook(requiredEnv("ALERTS_DISCORD_WEBHOOK_URL"), {
        username: "Status Monitor",
        content: `${prefix} **${alert.service}**: ${alert.message}`,
      }),
    );
    return new Response(null, { status: 202 });
  },
);

app.command(
  "webhooks",
  "List configured incoming webhook routes",
  async (c) => {
    const routes = app.webhooks
      .map((route) => `- \`${route.path}\` (${route.methods.join(", ")})`)
      .join("\n");
    await c.replyEphemeral(`Incoming webhooks:\n${routes}`);
  },
);

export default app;
