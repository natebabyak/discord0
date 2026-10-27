import {
  commandsFeature,
  createClient,
  createCommand,
  httpFeature,
  interactionsFeature,
  restFeature,
} from "discord0";
const ping = createCommand({ name: "ping", description: "Ping" }).handler(
  async ({ ctx }) => {
    await ctx.reply("Pong!");
  },
);
export const app = createClient({
  features: [
    restFeature(),
    interactionsFeature(),
    commandsFeature({ commands: [ping] }),
    httpFeature({ publicKey: "0".repeat(64) }),
  ],
});
