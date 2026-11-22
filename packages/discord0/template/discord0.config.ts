import adapter from "@discord0/adapter-cloudflare";
import { defineConfig } from "discord0";

export default defineConfig({
  entry: "src/index.ts",
  adapter: adapter(),
  // Your test server. `discord0 dev` syncs commands to it on start and on change.
  guild: process.env.DISCORD_GUILD_ID,
  sync: {
    // dev: false, // never sync from `discord0 dev`
    deploy: "global", // after `discord0 deploy`: "global", "guild", or false
  },
});
