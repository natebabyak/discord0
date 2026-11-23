import { Discord } from "discord0";

const app = new Discord();

app.user("User Info", async (c) => {
  const { target_id, resolved } = c.interaction.data;
  const user = resolved.users[target_id];
  const name = user?.global_name ?? user?.username ?? target_id;
  await c.replyEphemeral(`**${name}** (\`${target_id}\`)`);
});

app.message("Word Count", async (c) => {
  const { target_id, resolved } = c.interaction.data;
  const content = resolved.messages[target_id]?.content.trim() ?? "";
  const words = content ? content.split(/\s+/).length : 0;
  await c.replyEphemeral(`${words} word(s), ${content.length} character(s).`);
});

export default app;
