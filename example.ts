import {
  Client,
  EmbedBuilder,
  SlashCommand,
} from "./src/index";

declare const process: { env: Record<string, string | undefined> };

// ─── Config ───────────────────────────────────────────────────────────────────

const TOKEN = process.env.DISCORD_TOKEN!;
const APPLICATION_ID = process.env.DISCORD_APPLICATION_ID!;
const PUBLIC_KEY = process.env.DISCORD_PUBLIC_KEY!;

const client = new Client({
  token: TOKEN,
  applicationId: APPLICATION_ID,
});

const pingCommand = new SlashCommand("ping", "Replies with Pong!");

const echoCommand = new SlashCommand("echo", "Echoes your message back")
  .addStringOption("message", (option) =>
    option.setDescription("The message to echo").setRequired(true),
  )
  .addBooleanOption("ephemeral", (option) =>
    option.setDescription("Only show to you?"),
  );

const addCommand = new SlashCommand("add", "Add two numbers")
  .addNumberOption("a", (option) =>
    option.setDescription("First number").setRequired(true),
  )
  .addNumberOption("b", (option) =>
    option.setDescription("Second number").setRequired(true),
  );

client.command(pingCommand, async (ctx) => {
  await ctx.reply({ content: "🏓 Pong!" });
});

client.command(echoCommand, async (ctx) => {
  const ephemeral = ctx.options.ephemeral ?? false;

  if (ephemeral) {
    await ctx.replyEphemeral({ content: ctx.options.message });
  } else {
    await ctx.reply({ content: ctx.options.message });
  }
});

client.command(addCommand, async (ctx) => {
  const a = ctx.options.a;
  const b = ctx.options.b;
  if (a === undefined || b === undefined) {
    await ctx.replyEphemeral({ content: "Missing required options." });
    return;
  }

  const embed = new EmbedBuilder()
    .setTitle("Math Result")
    .setDescription(`${a} + ${b} = **${a + b}**`)
    .setColor(0x57f287)
    .setTimestamp();

  await ctx.reply({ embeds: [embed.toJSON()] });
});

await client.syncGlobalCommands();
console.log("Commands registered.");

client.startServer({
  publicKey: PUBLIC_KEY,
  port: 3000,
  path: "/interactions",
});
