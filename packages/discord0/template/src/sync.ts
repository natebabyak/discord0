import {
  commandsFeature,
  commandSyncFeature,
  createClient,
  interactionsFeature,
  rateLimitsFeature,
  restFeature,
} from "discord0";

import { commands } from "./commands";

if (!process.env.BOT_TOKEN && !process.env.DISCORD_TOKEN) {
  throw new Error("Set BOT_TOKEN in .env before syncing commands.");
}

const app = createClient({
  features: [
    rateLimitsFeature(),
    restFeature(),
    interactionsFeature(),
    commandsFeature({ commands }),
    commandSyncFeature({ guildId: process.env.GUILD_ID }),
  ],
});

const registered = await app.syncCommands();
console.log(`Synced ${registered?.length ?? 0} commands.`);
