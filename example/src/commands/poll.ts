import {
  ButtonStyle,
  ComponentType,
  EmbedBuilder,
  SlashCommand,
  type ActionRowComponent,
} from "@natebabyak/discord.ts";

interface PollOption {
  label: string;
  votes: Set<string>;
}

interface PollState {
  id: string;
  creatorId: string;
  question: string;
  options: PollOption[];
  anonymous: boolean;
  allowMulti: boolean;
  closed: boolean;
}

const prefix = "poll:";
const polls = new Map<string, PollState>();

function pollButtons(poll: PollState): ActionRowComponent[] {
  const voteButtons = poll.options.map((option, index) => ({
    type: ComponentType.Button as const,
    style: ButtonStyle.Primary as const,
    custom_id: `${prefix}${poll.id}:vote:${index}`,
    label: `${option.label} (${option.votes.size})`,
    disabled: poll.closed,
  }));

  return [
    {
      type: ComponentType.ActionRow,
      components: voteButtons,
    },
    {
      type: ComponentType.ActionRow,
      components: [
        {
          type: ComponentType.Button,
          style: poll.closed ? ButtonStyle.Secondary : ButtonStyle.Danger,
          custom_id: `${prefix}${poll.id}:toggle`,
          label: poll.closed ? "Reopen Poll" : "Close Poll",
        },
      ],
    },
  ];
}

function pollEmbed(poll: PollState): EmbedBuilder {
  const totalVotes = poll.options.reduce((sum, option) => sum + option.votes.size, 0);
  const lines = poll.options.map((option, index) => {
    const voters = [...option.votes];
    const voterText =
      poll.anonymous || voters.length === 0
        ? ""
        : `\nVoters: ${voters.map((id) => `<@${id}>`).join(", ")}`;
    return `**${index + 1}. ${option.label}** - ${option.votes.size} vote(s)${voterText}`;
  });

  return new EmbedBuilder()
    .setTitle("Community Poll")
    .setDescription(lines.join("\n\n"))
    .addFields(
      { name: "Question", value: poll.question },
      { name: "Total Votes", value: `${totalVotes}`, inline: true },
      {
        name: "Mode",
        value: poll.allowMulti ? "Multi-select enabled" : "Single-choice",
        inline: true,
      },
      { name: "Status", value: poll.closed ? "Closed" : "Open", inline: true },
    )
    .setColor(poll.closed ? 0x80848e : 0x5865f2)
    .setTimestamp();
}

export default new SlashCommand("poll", "Create a quick poll with vote buttons.")
  .setDMPermission(false)
  .addStringOption("question", (option) =>
    option
      .setDescription("What should people vote on?")
      .setMinLength(5)
      .setMaxLength(120)
      .setRequired(true),
  )
  .addStringOption("option_a", (option) =>
    option.setDescription("First option label").setMinLength(1).setMaxLength(40).setRequired(true),
  )
  .addStringOption("option_b", (option) =>
    option.setDescription("Second option label").setMinLength(1).setMaxLength(40).setRequired(true),
  )
  .addStringOption("option_c", (option) =>
    option.setDescription("Optional third choice").setMinLength(1).setMaxLength(40),
  )
  .addBooleanOption("multi", (option) =>
    option
      .setDescription("Allow users to vote for multiple options")
      .setRequired(false),
  )
  .addBooleanOption("anonymous", (option) =>
    option.setDescription("Hide voter identities in the poll embed").setRequired(false),
  )
  .handle(async (ctx) => {
    const user = ctx.user;
    if (!user) {
      await ctx.replyEphemeral({ content: "Could not resolve the poll author." });
      return;
    }

    await ctx.defer();

    const options = [ctx.options.option_a, ctx.options.option_b, ctx.options.option_c]
      .filter((value): value is string => Boolean(value))
      .map((label) => ({ label, votes: new Set<string>() }));

    const pollId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const poll: PollState = {
      id: pollId,
      creatorId: user.id,
      question: ctx.options.question,
      options,
      anonymous: ctx.options.anonymous ?? false,
      allowMulti: ctx.options.multi ?? false,
      closed: false,
    };
    polls.set(poll.id, poll);

    await ctx.editReply({
      content: `<@${user.id}> started a poll: **${poll.question}**`,
      embeds: [pollEmbed(poll).toJSON()],
      components: pollButtons(poll),
    });
  })
  .onComponent(prefix, async (ctx) => {
    const [tag, pollId, action, indexRaw] = ctx.customId.split(":");
    if (tag !== "poll" || !pollId || !action) return;

    const poll = polls.get(pollId);
    if (!poll) {
      await ctx.replyEphemeral({ content: "This poll no longer exists." });
      return;
    }

    const actorId = ctx.user?.id;
    if (!actorId) {
      await ctx.replyEphemeral({ content: "Could not resolve interaction user." });
      return;
    }

    if (action === "toggle") {
      if (actorId !== poll.creatorId) {
        await ctx.replyEphemeral({
          content: "Only the poll creator can close or reopen this poll.",
        });
        return;
      }

      poll.closed = !poll.closed;
      await ctx.update({
        embeds: [pollEmbed(poll).toJSON()],
        components: pollButtons(poll),
      });
      return;
    }

    if (action === "vote") {
      if (poll.closed) {
        await ctx.replyEphemeral({ content: "This poll is closed." });
        return;
      }

      const index = Number.parseInt(indexRaw ?? "", 10);
      const option = poll.options[index];
      if (!Number.isInteger(index) || !option) {
        await ctx.replyEphemeral({ content: "Invalid poll option." });
        return;
      }

      if (option.votes.has(actorId)) {
        option.votes.delete(actorId);
      } else {
        if (!poll.allowMulti) {
          for (const entry of poll.options) entry.votes.delete(actorId);
        }
        option.votes.add(actorId);
      }

      await ctx.update({
        embeds: [pollEmbed(poll).toJSON()],
        components: pollButtons(poll),
      });
    }
  });
