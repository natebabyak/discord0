import { ApplicationCommandOptionType, Discord } from "discord0";

const TOPICS = [
  { name: "Quick Start", slug: "start/quick-start" },
  { name: "Features", slug: "guides/features" },
  { name: "Deferred Work", slug: "guides/deferred-work" },
  { name: "Events", slug: "guides/events" },
  { name: "Scheduled Tasks", slug: "guides/scheduled-tasks" },
  { name: "Webhooks", slug: "guides/webhooks" },
  { name: "Testing", slug: "guides/testing" },
] as const;

const app = new Discord();

app.command(
  {
    name: "docs",
    description: "Look up a discord0 documentation topic",
    options: [
      {
        type: ApplicationCommandOptionType.String,
        name: "topic",
        description: "Documentation page to link",
        required: true,
        autocomplete: true,
      },
    ],
  },
  (c) => {
    const match = TOPICS.find((topic) => topic.slug === c.options.topic);
    if (!match) return `No docs page found for \`${c.options.topic}\`.`;
    return `**${match.name}**: https://discord0.babyak.dev/${match.slug}`;
  },
);

app.autocomplete("docs", (c) => {
  const query = String(c.focused?.value ?? "").toLowerCase();
  return TOPICS.filter(
    (topic) =>
      topic.name.toLowerCase().includes(query) ||
      topic.slug.toLowerCase().includes(query),
  )
    .slice(0, 25)
    .map((topic) => ({ name: topic.name, value: topic.slug }));
});

export default app;
