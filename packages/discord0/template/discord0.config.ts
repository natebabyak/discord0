import { defineConfig } from "discord0/config";

export default defineConfig({
  entry: "src/index.ts",
  adapter: "cloudflare",
  // Your test server's ID. `bun dev` syncs commands to it on start and on change.
  // guild: "YOUR_SERVER_ID",
  sync: {
    // dev: false, // never sync from `bun dev`
    deploy: "global", // after `bun run deploy`: "global", "guild", or false
  },
});
