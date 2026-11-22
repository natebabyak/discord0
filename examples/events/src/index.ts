import { Discord } from "discord0";

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name}`);
  return value;
}

/** Tracks installs independently; mounted sub-apps can share event types. */
export const installCounts = { guild: 0, user: 0 };

const analytics = new Discord().event("APPLICATION_AUTHORIZED", (c) => {
  if (c.data.guild) installCounts.guild += 1;
  else installCounts.user += 1;
});

const app = new Discord()
  .event("APPLICATION_AUTHORIZED", (c) => {
    const where = c.data.guild
      ? `in **${c.data.guild.name}**`
      : "as a user app";
    return c.send(
      requiredEnv("INSTALLS_CHANNEL_ID"),
      `${c.data.user.username} installed the app ${where}.`,
    );
  })
  .event("APPLICATION_DEAUTHORIZED", (c) =>
    c.executeWebhook(requiredEnv("AUDIT_WEBHOOK_URL"), {
      content: `${c.data.user.username} removed the app at ${c.timestamp.toISOString()}.`,
    }),
  )
  .event("ENTITLEMENT_CREATE", (c) =>
    c.send(
      requiredEnv("BILLING_CHANNEL_ID"),
      `User <@${c.data.user_id}> activated SKU \`${c.data.sku_id}\`.`,
    ),
  )
  .event("ENTITLEMENT_DELETE", (c) =>
    c.send(
      requiredEnv("BILLING_CHANNEL_ID"),
      `User <@${c.data.user_id}> ended SKU \`${c.data.sku_id}\`.`,
    ),
  )
  .route(analytics);

export default app;
