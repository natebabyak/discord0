import {
  REST,
  InteractionRouter,
  serve,
  ApplicationCommandOptionType,
  type ApplicationCommandDefinition,
} from "./src/index";

declare const process: { env: Record<string, string | undefined> };

// ─── Config ───────────────────────────────────────────────────────────────────

const TOKEN = process.env.DISCORD_TOKEN!;
const APPLICATION_ID = process.env.DISCORD_APPLICATION_ID!;
const PUBLIC_KEY = process.env.DISCORD_PUBLIC_KEY!;

// ─── REST client ──────────────────────────────────────────────────────────────

const rest = new REST(TOKEN);

// ─── Register commands ────────────────────────────────────────────────────────

const commands: ApplicationCommandDefinition[] = [
  {
    name: "ping",
    description: "Replies with Pong!",
  },
  {
    name: "echo",
    description: "Echoes your message back",
    options: [
      {
        name: "message",
        description: "The message to echo",
        type: ApplicationCommandOptionType.String,
        required: true,
      },
      {
        name: "ephemeral",
        description: "Only show to you?",
        type: ApplicationCommandOptionType.Boolean,
      },
    ],
  },
  {
    name: "math",
    description: "Math operations",
    options: [
      {
        name: "add",
        description: "Add two numbers",
        type: ApplicationCommandOptionType.SubCommand,
        options: [
          {
            name: "a",
            description: "First number",
            type: ApplicationCommandOptionType.Number,
            required: true,
          },
          {
            name: "b",
            description: "Second number",
            type: ApplicationCommandOptionType.Number,
            required: true,
          },
        ],
      },
      {
        name: "multiply",
        description: "Multiply two numbers",
        type: ApplicationCommandOptionType.SubCommand,
        options: [
          {
            name: "a",
            description: "First number",
            type: ApplicationCommandOptionType.Number,
            required: true,
          },
          {
            name: "b",
            description: "Second number",
            type: ApplicationCommandOptionType.Number,
            required: true,
          },
        ],
      },
    ],
  },
];

await rest.bulkOverwriteGlobalCommands(APPLICATION_ID, commands);
console.log("Commands registered.");

// ─── Interaction Router ───────────────────────────────────────────────────────

const router = new InteractionRouter(rest, APPLICATION_ID);

router.command("ping", async (ctx) => {
  await ctx.reply({ content: "🏓 Pong!" });
});

router.command("echo", async (ctx) => {
  const message = ctx.options.getString("message", true);
  const ephemeral = ctx.options.getBoolean("ephemeral") ?? false;

  if (ephemeral) {
    await ctx.replyEphemeral({ content: message });
  } else {
    await ctx.reply({ content: message });
  }
});

router.command("math", async (ctx) => {
  const sub = ctx.options.getSubCommand();
  if (!sub) return ctx.replyEphemeral({ content: "Unknown sub-command." });

  const a = sub.resolver.getNumber("a", true);
  const b = sub.resolver.getNumber("b", true);

  const result =
    sub.name === "add" ? a + b : sub.name === "multiply" ? a * b : null;

  if (result === null)
    return ctx.replyEphemeral({ content: "Unknown operation." });

  await ctx.reply({ content: `Result: **${result}**` });
});

// ─── HTTP Server ──────────────────────────────────────────────────────────────

serve(router, {
  publicKey: PUBLIC_KEY,
  port: 3000,
  path: "/interactions",
});
