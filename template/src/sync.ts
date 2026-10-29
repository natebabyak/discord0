import { createClient } from "discord0/core";
import { syncCommands } from "discord0/commands/sync";

import { commands } from "./commands";

if (!process.env.BOT_TOKEN && !process.env.DISCORD_TOKEN) {
  throw new Error("Set BOT_TOKEN in .env before syncing commands.");
}

const app = createClient({ features: {} });

const registered = await syncCommands(app.rest, commands, {
  guildId: process.env.GUILD_ID,
});
console.log(`Synced ${registered?.length ?? 0} commands.`);
