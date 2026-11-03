import { createApp } from "discord0";

import { commands } from "./commands";

const botToken = process.env.DISCORD_BOT_TOKEN;
const publicKey = process.env.DISCORD_PUBLIC_KEY;

export const app = createApp({
  botToken,
  commands,
  publicKey,
});
