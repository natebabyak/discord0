import {
  ButtonStyle,
  type ComponentMessageData,
  ComponentType,
  createActionRow,
  createButton,
  createComponentMessage,
  createContainer,
  createCustomId,
  createModal,
  createSection,
  createSeparator,
  createStringSelect,
  createTextDisplay,
  SeparatorSpacingSize,
} from "discord0";

import type { Priority, Ticket, TicketStatus } from "./store";

/** Shared custom ID templates keep buttons, modals, and handlers in sync. */
export const claimTicketId = createCustomId("ticket-claim:{id}");
export const noteModalId = createCustomId("ticket-note:{id}");

const accentColors: Record<Priority, number> = {
  low: 0x57f287,
  normal: 0x5865f2,
  urgent: 0xed4245,
};

const statusLabels: Record<TicketStatus, string> = {
  open: "Open",
  in_progress: "In Progress",
  closed: "Closed",
};

/** Renders a ticket as a reusable Components v2 card. */
export function ticketCard(ticket: Ticket): ComponentMessageData {
  const closed = ticket.status === "closed";
  const accent = closed ? 0x99aab5 : accentColors[ticket.priority];
  const assignee = ticket.assigneeId ? `<@${ticket.assigneeId}>` : "Unassigned";
  const notesText = ticket.notes.length
    ? `\n**Notes (${ticket.notes.length})**\n${ticket.notes.map((n) => `- ${n}`).join("\n")}`
    : "";

  const header = createSection(
    [
      createTextDisplay(`### Ticket #${ticket.id} — ${ticket.topic}`),
      createTextDisplay(
        `**Status:** ${statusLabels[ticket.status]} · **Priority:** ${ticket.priority} · **Owner:** ${assignee}`,
      ),
    ],
    createButton({
      custom_id: claimTicketId.id({ id: ticket.id }),
      label: ticket.assigneeId ? "Reassign to me" : "Claim",
      style: ButtonStyle.Secondary,
      disabled: closed,
    }),
  );

  const controls = createActionRow([
    createButton({
      custom_id: noteModalId.id({ id: ticket.id }),
      label: "Add Note",
      style: ButtonStyle.Primary,
      disabled: closed,
    }),
    createButton({
      custom_id: `ticket-close:${ticket.id}`,
      label: closed ? "Closed" : "Close Ticket",
      style: ButtonStyle.Danger,
      disabled: closed,
    }),
  ]);

  const statusSelect = createActionRow([
    createStringSelect(
      `ticket-status:${ticket.id}`,
      [
        { label: "Open", value: "open", default: ticket.status === "open" },
        {
          label: "In Progress",
          value: "in_progress",
          default: ticket.status === "in_progress",
        },
        {
          label: "Closed",
          value: "closed",
          default: ticket.status === "closed",
        },
      ],
      { placeholder: "Change status" },
    ),
  ]);

  return createComponentMessage([
    createContainer(
      [
        header,
        createSeparator({ spacing: SeparatorSpacingSize.Small }),
        createTextDisplay(`${ticket.summary}${notesText}`),
        createSeparator({ spacing: SeparatorSpacingSize.Small }),
        statusSelect,
        controls,
      ],
      { accent_color: accent },
    ),
  ]);
}

/** Modal opened when a responder clicks "Add Note" on a ticket card. */
export function buildNoteModal(ticketId: string) {
  return createModal({
    custom_id: noteModalId.id({ id: ticketId }),
    title: `Add note to Ticket #${ticketId}`,
    components: [
      {
        type: ComponentType.Label,
        label: "Internal note",
        description: "Added to the ticket card and visible to responders.",
        component: {
          type: ComponentType.TextInput,
          custom_id: "note",
          style: 2, // Paragraph
          required: true,
          max_length: 500,
        },
      },
    ],
  });
}
