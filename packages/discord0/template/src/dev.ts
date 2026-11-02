import { createInteractionHandler } from "discord0";
import { createApp } from "./app";

const publicKey = process.env.PUBLIC_KEY || process.env.DISCORD_PUBLIC_KEY;
if (!publicKey) throw new Error("Set PUBLIC_KEY in .env before running bun dev");

const app = createApp();
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(process.env.PORT ?? 3000),
  fetch: createInteractionHandler(app.router, {
    publicKey,
    waitUntil: completion => { void completion.catch(console.error); },
  }),
});

console.log(`Discord interactions listening at ${new URL("/interactions", server.url)}`);
export default server;
