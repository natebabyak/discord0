export type Priority = "low" | "normal" | "urgent";
export type TicketStatus = "open" | "in_progress" | "closed";

export interface Ticket {
  id: string;
  topic: string;
  priority: Priority;
  status: TicketStatus;
  summary: string;
  authorId: string;
  assigneeId?: string;
  notes: string[];
}

export const TOPICS = [
  "billing",
  "bug-report",
  "deployment",
  "onboarding",
  "permissions",
  "rate-limits",
] as const;

let sequence = 0;
const tickets = new Map<string, Ticket>();

export function createTicket(input: {
  topic: string;
  priority: Priority;
  summary: string;
  authorId: string;
}): Ticket {
  sequence += 1;
  const ticket: Ticket = {
    id: String(sequence),
    topic: input.topic,
    priority: input.priority,
    status: "open",
    summary: input.summary,
    authorId: input.authorId,
    notes: [],
  };
  tickets.set(ticket.id, ticket);
  return ticket;
}

export function getTicket(id: string): Ticket | undefined {
  return tickets.get(id);
}

export function listTicketsForUser(userId: string): Ticket[] {
  return [...tickets.values()].filter((ticket) => ticket.authorId === userId);
}

export function resetTickets(): void {
  sequence = 0;
  tickets.clear();
}
