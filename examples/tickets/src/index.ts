import { Discord } from "discord0";

import { quickActions } from "./features/quick-actions";
import { tickets } from "./features/tickets";

export const metrics = {
  started: 0,
  finished: 0,
  lastDurationMs: 0,
  errors: [] as { error: unknown; durationMs: number }[],
};

const app = new Discord({
  messages: {
    error: "The support desk hit a snag. Please try again in a moment.",
    unavailable: "That ticket action is no longer available.",
    noResponse: "The support desk had nothing to say.",
  },
})
  .beforeHandle(() => {
    metrics.started += 1;
  })
  .afterHandle((_interaction, durationMs) => {
    metrics.finished += 1;
    metrics.lastDurationMs = durationMs;
  })
  .onError((error, _interaction, durationMs) => {
    metrics.errors.push({ error, durationMs });
  })
  .route("ticket", "Manage support tickets", tickets)
  .route(quickActions);

export default app;
