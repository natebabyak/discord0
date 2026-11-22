import { Discord } from "discord0";

/** Where reminders go: set `STANDUP_CHANNEL_ID` in `.env`. */
const channelId = () => {
  const id = process.env.STANDUP_CHANNEL_ID;
  if (!id) throw new Error("Set STANDUP_CHANNEL_ID");
  return id;
};

const weekday = (date: Date) =>
  date.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });

const app = new Discord();

// 12:45 UTC on weekdays: a reminder 15 minutes before standup.
app.task("standup", "45 12 * * 1-5", async (c) => {
  const day = weekday(c.scheduledTime);
  await c.send(channelId(), `Standup in 15 minutes. Happy ${day}!`);
  if (day === "Friday")
    await c.send(channelId(), {
      content: "Post your demos in the thread before the weekend.",
      flags: 4096, // suppress notifications
    });
});

// Lets someone post the reminder early, by running the same task.
app.command("standup", "Post the standup reminder now", async (c) => {
  await c.defer(true);
  await app.runTask("standup");
  return "Posted the reminder.";
});

export default app;
