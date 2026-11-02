import { createClient } from "discord0/core";
import { syncCommands } from "discord0/commands/sync";
import { commands } from "./commands";

const token = process.env.BOT_TOKEN;
if (!token) throw new Error("Set BOT_TOKEN in .env before syncing commands.");

const app = createClient({ features: {}, rest: { token } });
const registered = await syncCommands(app.rest, commands, {
  applicationId: process.env.APPLICATION_ID || undefined,
  guildId: process.env.GUILD_ID || undefined,
});
console.log(`Synced ${registered?.length ?? 0} commands.`);
