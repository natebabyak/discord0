import { describe, expect, test } from "bun:test";

import {
  ApplicationCommandOptionType,
  ComponentType,
  createModal,
  Discord,
} from "../src";
import {
  buildCommand,
  buildComponent,
  createTestClient,
  testIds,
} from "../src/testing";

const tickets = new Discord().command(
  {
    name: "open",
    description: "Open a ticket",
    options: [
      {
        name: "title",
        description: "Title",
        type: ApplicationCommandOptionType.String,
        required: true,
      },
    ],
  },
  (c) => `Opened ${c.options.title}`,
);

function bot() {
  return new Discord({ autoDeferAfterMs: 10 })
    .command("ping", "Ping", () => "Pong!")
    .command(
      {
        name: "roll",
        description: "Roll",
        options: [
          {
            name: "sides",
            description: "Sides",
            type: ApplicationCommandOptionType.Integer,
          },
          {
            name: "secret",
            description: "Secret",
            type: ApplicationCommandOptionType.Boolean,
          },
          {
            name: "fruit",
            description: "Fruit",
            type: ApplicationCommandOptionType.String,
            autocomplete: true,
          },
        ],
      },
      async (c) => {
        const text = `${c.user?.username} rolled d${c.options.sides ?? 6}`;
        if (c.options.secret) await c.replyEphemeral(text);
        else return text;
      },
    )
    .command("slow", "Slow", async (c) => {
      await new Promise((resolve) => setTimeout(resolve, 30));
      await c.followUp("And one more thing");
      return "Done";
    })
    .command("edit", "Edit", async (c) => {
      await c.defer(true);
      await c.editReply("Working");
      await c.editReply({ content: "Finished", embeds: [] });
      const message = await c.getReply();
      await c.followUp(`Edited ${message?.content}`);
    })
    .command("broken", "Broken", () => {
      throw new Error("boom");
    })
    .command("feedback", "Feedback", (c) =>
      c.showModal(
        createModal({
          custom_id: "feedback",
          title: "Feedback",
          components: [
            {
              type: 18,
              label: "Comment",
              component: { type: 4, custom_id: "comment", style: 1 },
            },
          ],
        }),
      ),
    )
    .autocomplete("roll", (c) =>
      ["apple", "apricot", "banana"]
        .filter((fruit) => fruit.startsWith(String(c.focused?.value)))
        .map((fruit) => ({ name: fruit, value: fruit })),
    )
    .component("approve:{id}", (c) => c.update(`Approved ${c.params.id}`))
    .component("color", (c) => `Picked ${c.values.join(", ")}`)
    .modal("feedback", (c) => `Thanks: ${c.text("comment")}`)
    .route("ticket", "Tickets", tickets)
    .task("standup", "0 13 * * 1-5", async (c) => {
      await c.send("123", `Standup at ${c.scheduledTime.toISOString()}`);
      await c.send("456", { content: "Again", flags: 4096 });
    })
    .task("fails", "0 0 * * *", () => {
      throw new Error("task boom");
    });
}

describe("createTestClient", () => {
  test("runs a slash command through signed app.fetch", async () => {
    const result = await createTestClient(bot()).command("ping");
    expect(result.status).toBe(200);
    expect(result.response).toEqual({ type: 4, data: { content: "Pong!" } });
    expect(result.reply).toEqual({ content: "Pong!" });
    expect(result.deferred).toBe(false);
    expect(result.calls).toEqual([]);
    expect(result.errors).toEqual([]);
  });

  test("types options from the app's definitions, including subcommands", async () => {
    const client = createTestClient(bot());
    const roll = await client.command(
      "roll",
      { sides: 20, secret: true },
      { user: { username: "ana" }, guildId: testIds.guild },
    );
    expect(roll.reply).toEqual({ content: "ana rolled d20", flags: 64 });
    expect(roll.ephemeral).toBe(true);
    expect(roll.interaction).toMatchObject({
      guild_id: testIds.guild,
      data: {
        options: [
          { name: "sides", type: 4, value: 20 },
          { name: "secret", type: 5, value: true },
        ],
      },
    });
    expect(
      (await client.command("ticket open", { title: "Bug" })).reply,
    ).toEqual({ content: "Opened Bug" });
    await expect(client.command("roll", { sided: 1 })).rejects.toThrow(
      'has no option "sided"',
    );
    await expect(client.command("ticket")).rejects.toThrow("has subcommands");
    await expect(client.command("missing")).rejects.toThrow("no slash command");
  });

  test("records automatic deferrals, edits, and follow-ups", async () => {
    const client = createTestClient(bot());
    const slow = await client.command("slow");
    expect(slow.response).toEqual({ type: 5, data: { flags: 64 } });
    expect(slow.deferred).toBe(true);
    expect(slow.followUps).toEqual([{ content: "And one more thing" }]);
    expect(slow.edits).toEqual([{ content: "Done" }]);
    expect(slow.reply).toEqual({ content: "Done" });

    const edit = await client.command("edit");
    expect(edit.edits).toEqual([
      { content: "Working" },
      { content: "Finished", embeds: [] },
    ]);
    expect(edit.reply).toEqual({ content: "Finished", embeds: [] });
    expect(edit.followUps).toEqual([{ content: "Edited Finished" }]);
    expect(edit.calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      `PATCH /webhooks/${testIds.application}/${edit.interaction.token}/messages/@original`,
      `PATCH /webhooks/${testIds.application}/${edit.interaction.token}/messages/@original`,
      `GET /webhooks/${testIds.application}/${edit.interaction.token}/messages/@original`,
      `POST /webhooks/${testIds.application}/${edit.interaction.token}`,
    ]);
    expect(client.calls).toHaveLength(6);
  });

  test("components, modals, and autocomplete", async () => {
    const client = createTestClient(bot(), { transport: "dispatch" });
    const approve = await client.component("approve:42");
    expect(approve.response).toEqual({
      type: 7,
      data: { content: "Approved 42" },
    });
    expect(approve.reply).toEqual({ content: "Approved 42" });
    const color = await client.component("color", { values: ["red", "blue"] });
    expect(color.interaction).toMatchObject({
      data: { component_type: ComponentType.StringSelect },
    });
    expect(color.reply).toEqual({ content: "Picked red, blue" });

    const opened = await client.command("feedback");
    expect(opened.modal).toMatchObject({ custom_id: "feedback" });
    const submitted = await client.modal("feedback", { comment: "Nice" });
    expect(submitted.reply).toEqual({ content: "Thanks: Nice" });

    const choices = await client.autocomplete("roll", { fruit: "ap" }, "fruit");
    expect(choices.choices).toEqual([
      { name: "apple", value: "apple" },
      { name: "apricot", value: "apricot" },
    ]);
  });

  test("dispatch and fetch give the same results", async () => {
    const client = createTestClient(bot());
    for (const interaction of [
      buildCommand(bot(), "ping"),
      buildComponent("approve:7"),
    ]) {
      const fetched = await client.fetch(interaction);
      const dispatched = await client.dispatch(interaction);
      expect(fetched.response).toEqual(dispatched.response!);
    }
  });

  test("captures handler errors and lets REST calls be stubbed", async () => {
    const client = createTestClient(bot(), {
      rest: (call) =>
        call.method === "POST"
          ? new Response(JSON.stringify({ code: 10003, message: "Nope" }), {
              status: 404,
            })
          : undefined,
    });
    const original = console.error;
    console.error = () => {};
    try {
      const broken = await client.command("broken");
      expect(broken.reply).toEqual({
        content: "Something went wrong while handling this interaction.",
        flags: 64,
      });
      expect(String(broken.errors[0])).toContain("boom");
      const slow = await client.command("slow");
      expect(String(slow.errors[0])).toContain("Nope");
    } finally {
      console.error = original;
    }
  });

  test("runTask records what the task sent", async () => {
    const client = createTestClient(bot());
    const scheduledTime = new Date("2026-11-23T13:00:00Z");
    const result = await client.runTask("standup", { scheduledTime });
    expect(result.messages).toEqual([
      {
        channelId: "123",
        data: { content: "Standup at 2026-11-23T13:00:00.000Z" },
      },
      { channelId: "456", data: { content: "Again", flags: 4096 } },
    ]);
    expect(result.calls.map((call) => call.path)).toEqual([
      "/channels/123/messages",
      "/channels/456/messages",
    ]);
    await expect(client.runTask("fails")).rejects.toThrow("task boom");
  });

  test("records concurrent task and interaction REST calls separately", async () => {
    const app = new Discord({ publicKey: "" })
      .task("one", "* * * * *", async (c) => {
        await c.send("123", "one");
      })
      .task("two", "* * * * *", async (c) => {
        await c.send("456", "two");
      })
      .command("post", "Post", async (c) => {
        await c.rest.POST("/channels/{channel_id}/messages", {
          params: { path: { channel_id: "789" } },
          body: { content: "command" },
        });
        return "done";
      });
    const originalRest = app.rest;
    const client = createTestClient(app);
    const otherClient = createTestClient(app, { transport: "dispatch" });
    const [one, two, command, otherCommand] = await Promise.all([
      client.runTask("one"),
      client.runTask("two"),
      client.command("post"),
      otherClient.command("post"),
    ]);
    expect(one.messages).toEqual([
      { channelId: "123", data: { content: "one" } },
    ]);
    expect(two.messages).toEqual([
      { channelId: "456", data: { content: "two" } },
    ]);
    expect(command.calls.map((call) => call.path)).toEqual([
      "/channels/789/messages",
    ]);
    expect(otherCommand.calls.map((call) => call.path)).toEqual([
      "/channels/789/messages",
    ]);
    expect(client.calls).toHaveLength(3);
    expect(otherClient.calls).toHaveLength(1);
    expect(app.rest).toBe(originalRest);
    const unbound = new Request("https://discord0.test/interactions", {
      method: "POST",
    });
    await expect(app.fetch(unbound)).rejects.toThrow("DISCORD_PUBLIC_KEY");
  });

  test("signs requests for other endpoints and custom paths", async () => {
    let installs = 0;
    const app = new Discord({ path: "/discord" })
      .command("ping", "Ping", () => "Pong!")
      .event("APPLICATION_AUTHORIZED", () => {
        installs += 1;
      });
    const client = createTestClient(app);
    expect((await client.command("ping")).reply).toEqual({ content: "Pong!" });
    const pending: Promise<void>[] = [];
    const response = await app.fetch(
      await client.sign(
        {
          version: 1,
          application_id: testIds.application,
          type: 1,
          event: {
            type: "APPLICATION_AUTHORIZED",
            timestamp: "2026-11-22T00:00:00Z",
            data: {
              user: { id: testIds.user, username: "ana" },
              scopes: ["applications.commands"],
            },
          },
        },
        { path: "/events" },
      ),
      { waitUntil: (completion) => void pending.push(completion) },
    );
    await Promise.all(pending);
    expect(response.status).toBe(204);
    expect(installs).toBe(1);
    expect((await client.publicKey()).length).toBe(64);
  });
});
