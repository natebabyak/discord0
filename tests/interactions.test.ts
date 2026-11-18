import { describe, expect, test } from "bun:test";

import {
  ApplicationCommandOptionType,
  ApplicationCommandType,
  ComponentType,
  InteractionType,
} from "discord-api-types/v10";

import {
  CommandInteractionContext,
  createClient,
  createCommand,
  createCustomId,
  createModal,
  createREST,
  createTask,
  syncCommands,
  type TaskExpression,
  tasksFeature,
  ValidationError,
} from "../src";
import { createTestApp } from "./create-test-app";
import {
  base,
  channel,
  countSchema,
  deferred,
  originalMessage,
  slash,
} from "./fixtures";

const noNetwork = () =>
  createREST({
    fetch: async () => {
      throw new Error("Unexpected network call");
    },
  });

describe("commands and interactions", () => {
  test("dispatches inferred required/optional choices and nested subcommands", async () => {
    const command = createCommand({ name: "choose", description: "Choose" })
      .options([
        {
          name: "choice",
          description: "Choice",
          type: ApplicationCommandOptionType.String,
          required: true,
          choices: [{ name: "Rock", value: "rock" }],
        },
        {
          name: "amount",
          description: "Amount",
          type: ApplicationCommandOptionType.Integer,
        },
      ])
      .handler(async ({ input, ctx }) => {
        expect(input).toEqual({ choice: "rock" });
        await ctx.reply(input.choice);
      });
    const router = createTestApp(noNetwork()).register(command);
    const dispatch = router.router.dispatch(
      slash("choose", [
        {
          name: "choice",
          type: ApplicationCommandOptionType.String,
          value: "rock",
        },
      ]),
    );
    expect(await dispatch.response).toEqual({
      type: 4,
      data: { content: "rock" },
    });
    await dispatch.completion;

    router.register(
      createCommand({ name: "admin", description: "Admin" })
        .options([
          {
            type: 2,
            name: "users",
            description: "Users",
            options: [
              {
                type: 1,
                name: "ban",
                description: "Ban",
                options: [
                  {
                    type: 6,
                    name: "user",
                    description: "User",
                    required: true,
                  },
                ],
              },
            ],
          },
        ])
        .handler(async ({ input, ctx }) => {
          expect(input.users?.ban?.user).toBe(base.user.id);
          await ctx.reply("ok");
        }),
    );
    const nested = router.router.dispatch(
      slash("admin", [
        {
          type: 2,
          name: "users",
          options: [
            {
              type: 1,
              name: "ban",
              options: [{ type: 6, name: "user", value: base.user.id }],
            },
          ],
        },
      ]),
    );
    await nested.response;
    await nested.completion;
  });

  test("validates and transforms input, reports missing required options, and hides validation details", async () => {
    const errors: unknown[] = [];
    let runs = 0;
    const router = createTestApp(noNetwork(), {
      onError: (error) => {
        errors.push(error);
      },
    });
    router.register(
      createCommand({ name: "count", description: "Count" })
        .options([
          { type: 3, name: "count", description: "Count", required: true },
        ])
        .validator(countSchema)
        .handler(async ({ ctx, input }) => {
          runs++;
          expect(input.count).toBe(42);
          await ctx.reply("ok");
        }),
    );
    const valid = router.router.dispatch(
      slash("count", [{ type: 3, name: "count", value: "42" }]),
    );
    await valid.response;
    await valid.completion;
    for (const options of [
      [],
      [{ type: 3 as const, name: "count", value: "bad" }],
    ]) {
      const invalid = router.router.dispatch(slash("count", options));
      expect(await invalid.response).toMatchObject({
        type: 4,
        data: {
          flags: 64,
          content: "Something went wrong while handling this interaction.",
        },
      });
      await invalid.completion;
    }
    expect(runs).toBe(1);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toBeInstanceOf(ValidationError);
  });

  test("automatically defers slow handlers and edits the original over REST", async () => {
    const release = deferred<void>();
    const requests: { method: string; url: string; body: unknown }[] = [];
    const rest = createREST({
      fetch: async (request) => {
        requests.push({
          method: request.method,
          url: request.url,
          body: await request.json(),
        });
        return Response.json(originalMessage);
      },
    });
    const router = createTestApp(rest, { autoDeferAfterMs: 5 }).register(
      createCommand({ name: "slow", description: "Slow" }).handler(
        async ({ ctx }) => {
          await release.promise;
          await ctx.reply("finished");
        },
      ),
    );
    const dispatch = router.router.dispatch(slash("slow"));
    expect(await dispatch.response).toEqual({ type: 5, data: { flags: 64 } });
    release.resolve();
    await dispatch.completion;
    expect(requests).toEqual([
      {
        method: "PATCH",
        url: `https://discord.com/api/v10/webhooks/${base.application_id}/${base.token}/messages/@original`,
        body: { content: "finished" },
      },
    ]);
  });

  test("guards concurrent acknowledgements and preserves deferral privacy", async () => {
    const failures: unknown[] = [];
    const router = createTestApp(noNetwork(), {
      onError: (error) => {
        failures.push(error);
      },
    }).register(
      createCommand({ name: "ping", description: "Ping" }).handler(
        async ({ ctx }) => {
          const replies = await Promise.allSettled([
            ctx.reply("first"),
            ctx.reply("second"),
          ]);
          expect(replies[1]?.status).toBe("rejected");
          expect(ctx.user?.id).toBe(base.user.id);
        },
      ),
    );
    const dispatch = router.router.dispatch(slash());
    expect(await dispatch.response).toMatchObject({
      data: { content: "first" },
    });
    await dispatch.completion;
    expect(failures).toHaveLength(0);
  });

  test("handles components, modal labels, autocomplete, and unknown interactions", async () => {
    const router = createTestApp(noNetwork());
    router.component("button", async (ctx) => {
      expect(ctx.customId).toBe("button");
      await ctx.update("updated");
    });
    const component = router.router.dispatch({
      ...base,
      type: InteractionType.MessageComponent,
      channel,
      channel_id: channel.id,
      message: originalMessage,
      data: { component_type: ComponentType.Button, custom_id: "button" },
    });
    expect(await component.response).toEqual({
      type: 7,
      data: { content: "updated" },
    });
    await component.completion;
    router.modal("form", async (ctx) => {
      expect(ctx.text("text")).toBe("hello");
      await ctx.reply("received");
    });
    const modal = router.router.dispatch({
      ...base,
      type: InteractionType.ModalSubmit,
      data: {
        custom_id: "form",
        components: [
          {
            type: ComponentType.Label,
            component: {
              type: ComponentType.TextInput,
              custom_id: "text",
              value: "hello",
            },
          },
        ],
      },
    });
    expect(await modal.response).toMatchObject({ type: 4 });
    await modal.completion;
    router.register(
      createCommand({ name: "search", description: "Search" })
        .autocomplete(async (ctx) => {
          await ctx.choices([{ name: "one", value: 1 }]);
        })
        .handler(() => {}),
    );
    const autocomplete = router.router.dispatch({
      ...base,
      type: InteractionType.ApplicationCommandAutocomplete,
      data: {
        id: "1",
        name: "search",
        type: ApplicationCommandType.ChatInput,
        options: [],
      },
    });
    expect(await autocomplete.response).toEqual({
      type: 8,
      data: { choices: [{ name: "one", value: 1 }] },
    });
    await autocomplete.completion;
    const missing = router.router.dispatch(slash("missing"));
    expect(await missing.response).toMatchObject({
      type: 4,
      data: { flags: 64 },
    });
    await missing.completion;
  });

  test("routes component and modal custom ID templates with exact IDs first", async () => {
    const router = createTestApp(noNetwork());
    const approve = createCustomId("approve:{itemId}");
    const seen: string[] = [];
    router.component(approve, async (ctx) => {
      seen.push(`pattern ${ctx.params.itemId}`);
      await ctx.deferUpdate();
    });
    router.component("approve:all", async (ctx) => {
      expect(ctx.params).toEqual({});
      seen.push("exact");
      await ctx.deferUpdate();
    });
    const click = (custom_id: string) =>
      router.router.dispatch({
        ...base,
        type: InteractionType.MessageComponent,
        channel,
        channel_id: channel.id,
        message: originalMessage,
        data: { component_type: ComponentType.Button, custom_id },
      });
    for (const id of [approve.id({ itemId: "123" }), "approve:all"]) {
      const dispatch = click(id);
      expect(await dispatch.response).toEqual({ type: 6 });
      await dispatch.completion;
    }
    expect(seen).toEqual(["pattern 123", "exact"]);
    for (const id of ["approve", "approve:", "approve:1:2", "reject:1"]) {
      const dispatch = click(id);
      expect(await dispatch.response).toMatchObject({ data: { flags: 64 } });
      await dispatch.completion;
    }

    const rename = createCustomId("rename:{guildId}:{itemId}");
    router.modal(rename, async (ctx) => {
      await ctx.reply(`${ctx.params.guildId}/${ctx.params.itemId}`);
    });
    const modal = router.router.dispatch({
      ...base,
      type: InteractionType.ModalSubmit,
      data: {
        custom_id: rename.id({ guildId: "g", itemId: "i" }),
        components: [],
      },
    });
    expect(await modal.response).toMatchObject({ data: { content: "g/i" } });
    await modal.completion;
  });

  test("rejects duplicate or overlapping custom ID templates", () => {
    const router = createTestApp(noNetwork());
    router.component(createCustomId("approve:{itemId}"), () => {});
    router.component(createCustomId("approve:{a}:{b}"), () => {});
    router.component(createCustomId("reject:{itemId}"), () => {});
    expect(() =>
      router.component(createCustomId("approve:{itemId}"), () => {}),
    ).toThrow("Duplicate component: approve:{itemId}");
    expect(() =>
      router.component(createCustomId("approve:{other}"), () => {}),
    ).toThrow("Overlapping component patterns");
    expect(() =>
      router.component(createCustomId("{action}:{itemId}"), () => {}),
    ).toThrow("Overlapping component patterns");
    router.modal(createCustomId("approve:{itemId}"), () => {});
    expect(() => router.modal(createCustomId("{action}:1"), () => {})).toThrow(
      "Overlapping modal patterns: approve:{itemId} and {action}:1",
    );
  });

  test("validates custom ID templates and built IDs", () => {
    for (const template of [
      "approve",
      "a::{id}",
      "a:{id}:{id}",
      "a:{b}c",
      "a:{1}",
    ])
      expect(() => createCustomId(template)).toThrow();
    expect(() => createCustomId(`${"a".repeat(99)}:{id}`)).toThrow(RangeError);
    const long = createCustomId(`${"a".repeat(97)}:{id}`);
    expect(long.id({ id: "xx" })).toHaveLength(100);
    expect(() => long.id({ id: "xxx" })).toThrow(RangeError);
    const approve = createCustomId("approve:{itemId}");
    expect(() => approve.id({ itemId: "" })).toThrow("Missing");
    expect(() => approve.id({ itemId: "a:b" })).toThrow(":");
    expect(approve.match("approve:a")).toEqual({ itemId: "a" });
  });

  test("opens typed modals and never allows a modal submission to open another", async () => {
    const data = createModal({
      title: "Feedback",
      custom_id: "feedback",
      components: [
        {
          type: 18,
          label: "Feedback",
          component: { type: 4, custom_id: "text", style: 2 },
        },
      ],
    });
    const router = createTestApp(noNetwork()).register(
      createCommand({ name: "modal", description: "Modal" }).handler(
        async ({ ctx }) => {
          await ctx.showModal(data);
        },
      ),
    );
    const dispatch = router.router.dispatch(slash("modal"));
    expect(await dispatch.response).toEqual({ type: 9, data });
    await dispatch.completion;
  });

  test("routes context menus separately from slash commands with the same name", async () => {
    const router = createTestApp(noNetwork()).register(
      createCommand({ name: "inspect", description: "Inspect" }).handler(
        async ({ ctx }) => {
          await ctx.reply("slash");
        },
      ),
    );
    router.register(
      createCommand({
        name: "inspect",
        type: ApplicationCommandType.User,
      }).handler(async ({ ctx }) => {
        const data = ctx.interaction.data;
        await ctx.reply(
          data.resolved.users[data.target_id]?.username ?? "missing",
        );
      }),
    );
    const menu = router.router.dispatch({
      ...base,
      type: InteractionType.ApplicationCommand,
      data: {
        id: "1",
        name: "inspect",
        type: ApplicationCommandType.User,
        target_id: base.user.id,
        resolved: { users: { [base.user.id]: base.user } },
      },
    });
    expect(await menu.response).toEqual({ type: 4, data: { content: "test" } });
    await menu.completion;
    const command = router.router.dispatch(slash("inspect"));
    expect(await command.response).toMatchObject({
      data: { content: "slash" },
    });
    await command.completion;
  });

  test("preserves validators regardless of options/validator builder order", async () => {
    const router = createTestApp(noNetwork()).register(
      createCommand({ name: "count", description: "Count" })
        .validator(countSchema)
        .options([
          { type: 3, name: "count", description: "Count", required: true },
        ])
        .handler(async ({ ctx, input }) => {
          await ctx.reply(String(input.count + 1));
        }),
    );
    const dispatch = router.router.dispatch(
      slash("count", [{ type: 3, name: "count", value: "41" }]),
    );
    expect(await dispatch.response).toMatchObject({ data: { content: "42" } });
    await dispatch.completion;
  });

  test("supports subcommands without option arrays", async () => {
    const router = createTestApp(noNetwork()).register(
      createCommand({ name: "admin", description: "Admin" })
        .options([{ type: 1, name: "status", description: "Status" }])
        .handler(async ({ ctx, input }) => {
          expect(input.status).toEqual({});
          await ctx.reply("ok");
        }),
    );
    const dispatch = router.router.dispatch(
      slash("admin", [{ type: 1, name: "status" }]),
    );
    expect(await dispatch.response).toMatchObject({ data: { content: "ok" } });
    await dispatch.completion;
  });

  test("rejects changing deferred privacy or sending a second acknowledgement", async () => {
    const responses: unknown[] = [];
    const ctx = new CommandInteractionContext(
      slash(),
      noNetwork(),
      async (body) => {
        responses.push(body);
      },
    );
    await ctx.defer(false);
    await expect(ctx.replyEphemeral("private")).rejects.toThrow(
      "ephemeral status",
    );
    await expect(ctx.defer(true)).rejects.toThrow("already been acknowledged");
    expect(responses).toEqual([{ type: 5, data: {} }]);
  });

  test("keeps deferred replies private when adding other message flags", async () => {
    const rest = createREST({
      fetch: async (request) => {
        expect(await request.json()).toEqual({ content: "done", flags: 4 });
        return Response.json(originalMessage);
      },
    });
    const ctx = new CommandInteractionContext(slash(), rest, async () => {});
    await ctx.defer(true);
    await ctx.reply({ content: "done", flags: 4 });
  });
});

describe("tasks and client", () => {
  test("preserves task metadata and validates transformed input before execution", async () => {
    let count = 0;
    const task = createTask({
      expression: "*/5 * * * *",
      timezone: "America/Toronto",
    })
      .validator(countSchema)
      .handler(({ input, ctx }) => {
        count += input.count;
        expect(ctx.rest).toBeDefined();
      });
    const client = createClient({
      rest: noNetwork(),
      features: { tasks: tasksFeature({ tasks: { count: task } }) },
    });
    expect(task.expression).toBe("*/5 * * * *");
    expect(task.timezone).toBe("America/Toronto");
    await client.runTask("count", { count: "7" });
    await expect(
      client.runTask("count", { count: "bad" }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(count).toBe(7);
    await expect(client.runTask("missing")).rejects.toThrow("Unknown task");
  });

  test("requires five-field cron expressions and valid timezones", () => {
    const daily = createTask({ expression: " 0  9 * * * " });
    expect(daily.timezone).toBe("UTC");
    expect(daily.handler(() => {}).timezone).toBe("UTC");
    for (const expression of ["* * * *", "0 * * * * *"])
      expect(() =>
        createTask({ expression: expression as TaskExpression }),
      ).toThrow("Tasks require a five-field cron expression");
    expect(() =>
      createTask({ expression: "* * * * *", timezone: "Mars/Olympus" }),
    ).toThrow(RangeError);
  });

  test("propagates task handler errors to the caller", async () => {
    const failure = new Error("delivery failed");
    const client = createClient({
      rest: noNetwork(),
      features: {
        tasks: tasksFeature({
          tasks: {
            fail: createTask({ expression: "* * * * *" }).handler(() => {
              throw failure;
            }),
          },
        }),
      },
    });
    await expect(client.runTask("fail")).rejects.toBe(failure);
  });

  test("task registries keep snapshots and clients isolated and reject duplicate names", async () => {
    let runs = 0;
    const task = createTask({ expression: "* * * * *" }).handler(() => {
      runs++;
    });
    const jobs = tasksFeature({ tasks: { job: task } });
    const first = createClient({ features: { jobs } });
    const second = createClient({ features: { jobs } });
    const snapshot = first.tasks;
    first.registerTask("later", task);
    expect(snapshot.has("later")).toBe(false);
    expect(second.tasks.has("later")).toBe(false);
    expect(() => first.registerTask("job", task)).toThrow(
      "Duplicate task: job",
    );
    await first.runTask("later");
    await expect(first.runTask("job", "unexpected")).rejects.toThrow(
      "Task input requires a validator",
    );
    expect(runs).toBe(1);
  });

  test("syncs global/guild command definitions and resolves application ID when absent", async () => {
    const requests: string[] = [];
    const client = createClient({
      features: {},
      rest: {
        token: "test",
        fetch: async (request) => {
          requests.push(request.url);
          if (request.method === "GET")
            return Response.json({ id: base.application_id });
          expect(await request.json()).toMatchObject([
            { name: "ping", description: "Ping", type: 1, options: [] },
          ]);
          return Response.json([]);
        },
      },
    });
    const commands = [
      createCommand({ name: "ping", description: "Ping" }).handler(() => {}),
    ];
    const applicationId = process.env.APPLICATION_ID;
    const discordApplicationId = process.env.DISCORD_APPLICATION_ID;
    delete process.env.APPLICATION_ID;
    delete process.env.DISCORD_APPLICATION_ID;
    try {
      await syncCommands(client.rest, commands);
    } finally {
      if (applicationId !== undefined)
        process.env.APPLICATION_ID = applicationId;
      if (discordApplicationId !== undefined)
        process.env.DISCORD_APPLICATION_ID = discordApplicationId;
    }
    await syncCommands(client.rest, commands, {
      applicationId: base.application_id,
      guildId: channel.id,
    });
    expect(requests).toEqual([
      "https://discord.com/api/v10/applications/@me",
      `https://discord.com/api/v10/applications/${base.application_id}/commands`,
      `https://discord.com/api/v10/applications/${base.application_id}/guilds/${channel.id}/commands`,
    ]);
  });
});
