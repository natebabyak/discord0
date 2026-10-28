import {
  ApplicationCommandOptionType,
  commandsFeature,
  createClient,
  createCommand,
  createTask,
  httpFeature,
  interactionsFeature,
  serverFeature,
  syncCommands,
  tasksFeature,
} from "../packages/discord0/src";

const ping = createCommand({
  name: "ping",
  description: "Replies with Pong!",
}).handler(async ({ ctx }) => {
  await ctx.reply("Pong!");
});
const choose = createCommand({ name: "choose", description: "Choose a move" })
  .options([
    {
      name: "move",
      description: "Your move",
      type: ApplicationCommandOptionType.String,
      required: true,
      choices: [
        { name: "Rock", value: "rock" },
        { name: "Paper", value: "paper" },
        { name: "Scissors", value: "scissors" },
      ],
    },
  ])
  .handler(async ({ ctx, input }) => {
    await ctx.reply(`You chose ${input.move}.`);
  });

const digest = createTask({
  expression: "0 9 * * *",
  timezone: "America/Toronto",
}).handler(() => {
  console.log("Daily digest requested by the scheduler");
});
const app = createClient({
  features: {
    interactions: interactionsFeature(),
    commands: commandsFeature({ commands: [ping, choose] }),
    http: httpFeature(),
    server: serverFeature(),
    tasks: tasksFeature({ tasks: { digest } }),
  },
});

// Reads BOT_TOKEN and PUBLIC_KEY. Sync once on deployment, then serve /interactions.
await syncCommands(app.rest, app.commands);
app.startServer();
// An external scheduler invokes app.runTask("digest").
