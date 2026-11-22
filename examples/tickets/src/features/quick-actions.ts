import { Discord } from "discord0";

import { createTicket, listTicketsForUser } from "../store";
import { ticketCard } from "../ui";

/**
 * Top-level context menus kept in their own file and mounted without a prefix
 * (`app.route(quickActions)`). Context menus cannot be mounted under a name.
 */
export const quickActions = new Discord()
  .message("Turn into Ticket", (c) => {
    const { target_id, resolved } = c.interaction.data;
    const message = resolved.messages[target_id];
    const ticket = createTicket({
      topic: "triage",
      priority: "normal",
      summary: message?.content || "(Empty message)",
      authorId: message?.author.id ?? c.user?.id ?? "unknown",
    });
    return ticketCard(ticket);
  })
  .user("Ticket Summary", async (c) => {
    const { target_id, resolved } = c.interaction.data;
    const user = resolved.users[target_id];
    const open = listTicketsForUser(target_id);
    const name = user?.username ?? target_id;
    await c.replyEphemeral(
      open.length
        ? `${name} has ${open.length} ticket(s): ${open.map((t) => `#${t.id} (${t.status})`).join(", ")}.`
        : `${name} has no tickets.`,
    );
  });
