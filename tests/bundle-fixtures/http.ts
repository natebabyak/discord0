import {
  commandsFeature,
  createClient,
  createCommand,
  httpFeature,
  interactionsFeature,
} from "discord0";
const ping = createCommand({ name: "ping", description: "Ping" }).handler(
  async ({ ctx }) => {
    await ctx.reply("Pong!");
  },
);
export const app = createClient({
  features: {
    interactions: interactionsFeature(),
    commands: commandsFeature({ commands: [ping] }),
    http: httpFeature({ publicKey: "0".repeat(64) }),
  },
});
