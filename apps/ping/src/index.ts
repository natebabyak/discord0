import { createApp } from "discord0";

import { commands } from "./commands";

const botToken = process.env.DISCORD_BOT_TOKEN;

export const app = createApp({
  botToken,
  commands,
});
