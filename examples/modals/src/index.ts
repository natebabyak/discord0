import { ComponentType, createModal, Discord } from "discord0";

const app = new Discord();

app.command("feedback", "Open a feedback form", (c) =>
  c.showModal(
    createModal({
      custom_id: "feedback",
      title: "Send feedback",
      components: [
        {
          type: ComponentType.Label,
          label: "Subject",
          component: {
            type: ComponentType.TextInput,
            custom_id: "subject",
            style: 1, // Short
            required: true,
            max_length: 100,
          },
        },
        {
          type: ComponentType.Label,
          label: "Details",
          component: {
            type: ComponentType.TextInput,
            custom_id: "details",
            style: 2, // Paragraph
            required: true,
            max_length: 1000,
          },
        },
      ],
    }),
  ),
);

app.modal("feedback", async (c) => {
  const subject = c.text("subject")?.trim() ?? "";
  const details = c.text("details")?.trim() ?? "";
  await c.replyEphemeral(
    `Thanks for the feedback!\n**${subject}**\n${details}`,
  );
});

export default app;
