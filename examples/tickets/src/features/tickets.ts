import { ApplicationCommandOptionType, Discord, MessageFlags } from "discord0";

import {
  createTicket,
  getTicket,
  type Priority,
  type TicketStatus,
  TOPICS,
} from "../store";
import { buildNoteModal, claimTicketId, noteModalId, ticketCard } from "../ui";

/**
 * Nested sub-app mounted under `tickets` as a subcommand group:
 * `/ticket note add` and `/ticket note list`.
 */
const notes = new Discord()
  .command(
    {
      name: "add",
      description: "Attach an internal note to a ticket",
      options: [
        {
          type: ApplicationCommandOptionType.String,
          name: "id",
          description: "Ticket ID",
          required: true,
        },
        {
          type: ApplicationCommandOptionType.String,
          name: "body",
          description: "Note text",
          required: true,
        },
      ],
    },
    async (c) => {
      const ticket = getTicket(c.options.id);
      if (!ticket) {
        await c.replyEphemeral(`Ticket #${c.options.id} was not found.`);
        return;
      }
      ticket.notes.push(c.options.body);
      await c.replyEphemeral(
        `Added note #${ticket.notes.length} to Ticket #${ticket.id}.`,
      );
    },
  )
  .command(
    {
      name: "list",
      description: "List internal notes on a ticket",
      options: [
        {
          type: ApplicationCommandOptionType.String,
          name: "id",
          description: "Ticket ID",
          required: true,
        },
      ],
    },
    async (c) => {
      const ticket = getTicket(c.options.id);
      if (!ticket) {
        await c.replyEphemeral(`Ticket #${c.options.id} was not found.`);
        return;
      }
      const text = ticket.notes.length
        ? ticket.notes.map((note, index) => `${index + 1}. ${note}`).join("\n")
        : "No notes yet.";
      await c.replyEphemeral(`Notes for Ticket #${ticket.id}:\n${text}`);
    },
  );

/**
 * Ticket management feature sub-app, mounted at `/ticket` by `src/index.ts`.
 * Handler names and autocomplete paths stay relative to this sub-app.
 */
export const tickets = new Discord()
  .command(
    {
      name: "open",
      description: "Open a new support ticket",
      options: [
        {
          type: ApplicationCommandOptionType.String,
          name: "topic",
          description: "Support area",
          required: true,
          autocomplete: true,
        },
        {
          type: ApplicationCommandOptionType.String,
          name: "priority",
          description: "How urgent the request is",
          choices: [
            { name: "Low", value: "low" },
            { name: "Normal", value: "normal" },
            { name: "Urgent", value: "urgent" },
          ],
        },
        {
          type: ApplicationCommandOptionType.String,
          name: "summary",
          description: "Short description of the issue",
        },
      ],
    },
    (c) => {
      const ticket = createTicket({
        topic: c.options.topic,
        priority: (c.options.priority ?? "normal") as Priority,
        summary: c.options.summary ?? "No additional details provided.",
        authorId: c.user?.id ?? "unknown",
      });
      return ticketCard(ticket);
    },
  )
  // Relative to this sub-app: answers autocomplete for `/ticket open`.
  .autocomplete("open", (c) => {
    const query = String(c.focused?.value ?? "").toLowerCase();
    return TOPICS.filter((topic) => topic.includes(query)).map((topic) => ({
      name: topic,
      value: topic,
    }));
  })
  // Mount inner sub-app before `tickets` itself is mounted on the main app.
  .route("note", "Internal notes on a ticket", notes)
  .component(claimTicketId, async (c) => {
    const ticket = getTicket(c.params.id);
    if (!ticket) {
      await c.replyEphemeral(`Ticket #${c.params.id} no longer exists.`);
      return;
    }
    ticket.assigneeId = c.user?.id;
    if (ticket.status === "open") ticket.status = "in_progress";
    await c.update(ticketCard(ticket));
  })
  .component(noteModalId, async (c) => {
    const ticket = getTicket(c.params.id);
    if (!ticket) {
      await c.replyEphemeral(`Ticket #${c.params.id} no longer exists.`);
      return;
    }
    await c.showModal(buildNoteModal(ticket.id));
  })
  .component("ticket-status:{id}", async (c) => {
    const ticket = getTicket(c.params.id);
    const next = c.values[0] as TicketStatus | undefined;
    if (!ticket || !next) {
      await c.replyEphemeral(`Ticket #${c.params.id} no longer exists.`);
      return;
    }
    ticket.status = next;
    await c.update(ticketCard(ticket));
  })
  .component("ticket-close:{id}", async (c) => {
    const ticket = getTicket(c.params.id);
    if (!ticket) {
      await c.replyEphemeral(`Ticket #${c.params.id} no longer exists.`);
      return;
    }
    ticket.status = "closed";
    await c.update(ticketCard(ticket));
  })
  .modal(noteModalId, async (c) => {
    const ticket = getTicket(c.params.id);
    const body = c.text("note")?.trim();
    if (!ticket || !body) {
      await c.replyEphemeral(`Could not update Ticket #${c.params.id}.`);
      return;
    }
    ticket.notes.push(body);
    if (c.interaction.message) {
      await c.update(ticketCard(ticket));
      await c.followUp({
        content: `Added note to Ticket #${ticket.id}.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    await c.replyEphemeral(`Added note to Ticket #${ticket.id}.`);
  });
