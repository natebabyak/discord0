import { Discord0Error } from "../errors";
import type { components } from "../generated/discord-api";
import type { DiscordREST } from "./types";

/**
 * Channel message payload accepted by `c.send(channelId, data)` in task,
 * webhook, and event handlers.
 *
 * @see [Scheduled tasks](https://discord0.babyak.dev/guides/scheduled-tasks/#the-task-context)
 */
export type CreateMessageData = components["schemas"]["MessageCreateRequest"];

/**
 * Message payload accepted by `c.executeWebhook(webhook, data)` in webhook and
 * event handlers.
 *
 * @see [The webhook context](https://discord0.babyak.dev/guides/webhooks/#the-webhook-context)
 */
export type ExecuteWebhookData =
  components["schemas"]["IncomingWebhookRequestPartial"];

/**
 * Target Discord webhook for `c.executeWebhook()`: either its full URL from
 * Integrations → Webhooks, or `{ id, token }`.
 *
 * @see [The webhook context](https://discord0.babyak.dev/guides/webhooks/#the-webhook-context)
 */
export type DiscordWebhook = string | { id: string; token: string };

const webhookHosts = new Set([
  "discord.com",
  "discordapp.com",
  "canary.discord.com",
  "ptb.discord.com",
]);
const webhookPath = /^\/api(?:\/v\d+)?\/webhooks\/(\d+)\/([\w-]+)\/?$/;

function webhookTarget(webhook: DiscordWebhook): { id: string; token: string } {
  if (typeof webhook !== "string") return webhook;
  let url: URL | undefined;
  try {
    url = new URL(webhook);
  } catch {
    // Reported below.
  }
  const match =
    url?.protocol === "https:" && webhookHosts.has(url.hostname)
      ? webhookPath.exec(url.pathname)
      : null;
  if (!match)
    throw new Discord0Error(
      "INVALID_WEBHOOK_URL",
      "Pass a Discord webhook URL, such as https://discord.com/api/webhooks/<id>/<token>, or { id, token }",
    );
  return { id: match[1]!, token: match[2]! };
}

/** Posts a message to a channel as the bot, and returns it. */
export async function createMessage(
  rest: DiscordREST,
  channelId: string,
  data: string | CreateMessageData,
) {
  const result = await rest.POST("/channels/{channel_id}/messages", {
    params: { path: { channel_id: channelId } },
    body: typeof data === "string" ? { content: data } : data,
  });
  return result.data;
}

/** Posts a message through a webhook, which needs no bot token, and returns it. */
export async function executeWebhook(
  rest: DiscordREST,
  webhook: DiscordWebhook,
  data: string | ExecuteWebhookData,
) {
  const { id, token } = webhookTarget(webhook);
  const result = await rest.POST("/webhooks/{webhook_id}/{webhook_token}", {
    params: {
      path: { webhook_id: id, webhook_token: token },
      query: { wait: true },
    },
    body: typeof data === "string" ? { content: data } : data,
  });
  return result.data;
}
