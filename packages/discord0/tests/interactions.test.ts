import { describe, expect, test } from "bun:test";

import {
  type APIEntitlement,
  ApplicationCommandOptionType,
  ApplicationCommandType,
  ComponentType,
  EntitlementType,
  InteractionType,
  Locale,
} from "discord-api-types/v10";

import {
  CommandContext,
  createCustomId,
  createModal,
  Discord,
  type DiscordOptions,
  ValidationError,
} from "../src";
import { syncCommands } from "../src/commands/sync-commands";
import { createREST } from "../src/rest/create-rest";
import { restKey } from "../src/rest/internal";
import { base, channel, deferred, originalMessage, slash } from "./fixtures";

const entitlement = (
  skuId: string,
  fields: Partial<APIEntitlement> = {},
): APIEntitlement => ({
  id: "200000000000000001",
  sku_id: skuId,
  application_id: base.application_id,
  type: EntitlementType.Purchase,
  deleted: false,
  starts_at: null,
  ends_at: null,
  ...fields,
});

const noNetwork = () =>
  createREST({
    fetch: async () => {
      throw new Error("Unexpected network call");
    },
  });

function app(options: DiscordOptions = {}) {
  return new Discord({ [restKey]: noNetwork(), ...options });
}

async function run(
  bot: Discord,
  interaction: Parameters<Discord["dispatch"]>[0],
) {
  const dispatch = bot.dispatch(interaction);
  const response = await dispatch.response;
  await dispatch.completion;
  return response;
}

const click = (custom_id: string) => ({
  ...base,
  type: InteractionType.MessageComponent as const,
  channel,
  channel_id: channel.id,
  message: originalMessage,
  data: { component_type: ComponentType.Button as const, custom_id },
});

describe("commands", () => {
  test("a returned string is the reply", async () => {
    const bot = app().command("ping", "Ping", () => "Pong!");
    expect(await run(bot, slash())).toEqual({
      type: 4,
      data: { content: "Pong!" },
    });
    expect(bot.commands).toEqual([
      { name: "ping", description: "Ping", type: 1, options: [] },
    ]);
  });

  test("handlers may reply through the context instead", async () => {
    const bot = app().command("ping", "Ping", async (c) => {
      await c.replyEphemeral("secret");
    });
    expect(await run(bot, slash())).toEqual({
      type: 4,
      data: { content: "secret", flags: 64 },
    });
  });

  test("parses typed options, choices, and nested subcommands", async () => {
    const seen: unknown[] = [];
    const bot = app()
      .command(
        {
          name: "choose",
          description: "Choose",
          options: [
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
          ],
        },
        (c) => {
          seen.push(c.options);
          return c.options.choice;
        },
      )
      .command(
        {
          name: "admin",
          description: "Admin",
          options: [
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
            { type: 1, name: "status", description: "Status" },
          ],
        },
        (c) => {
          seen.push(c.options);
          return "ok";
        },
      );
    expect(
      await run(
        bot,
        slash("choose", [{ name: "choice", type: 3, value: "rock" }]),
      ),
    ).toEqual({ type: 4, data: { content: "rock" } });
    await run(
      bot,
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
    await run(bot, slash("admin", [{ type: 1, name: "status" }]));
    expect(seen).toEqual([
      { choice: "rock" },
      { users: { ban: { user: base.user.id } } },
      { status: {} },
    ]);
  });

  test("invalid options never reach the handler and get a generic error", async () => {
    const errors: unknown[] = [];
    let runs = 0;
    const bot = app()
      .onError((error) => {
        errors.push(error);
      })
      .command(
        {
          name: "count",
          description: "Count",
          options: [
            { type: 4, name: "count", description: "Count", required: true },
          ],
        },
        () => {
          runs++;
          return "ok";
        },
      );
    for (const options of [
      [],
      [{ type: 4 as const, name: "count", value: 1.5 }],
      [{ type: 3 as const, name: "count", value: "1" }],
      [{ type: 4 as const, name: "unknown", value: 1 }],
    ]) {
      expect(await run(bot, slash("count", options))).toEqual({
        type: 4,
        data: {
          flags: 64,
          content: "Something went wrong while handling this interaction.",
        },
      });
    }
    expect(runs).toBe(0);
    expect(errors).toHaveLength(4);
    for (const error of errors) expect(error).toBeInstanceOf(ValidationError);
  });

  test("defers slow handlers, then edits the original with the returned reply", async () => {
    const release = deferred<void>();
    const requests: { method: string; url: string; body: unknown }[] = [];
    const bot = new Discord({
      autoDeferAfterMs: 5,
      [restKey]: createREST({
        fetch: async (request) => {
          requests.push({
            method: request.method,
            url: request.url,
            body: await request.json(),
          });
          return Response.json(originalMessage);
        },
      }),
    }).command("slow", "Slow", async () => {
      await release.promise;
      return "finished";
    });
    const dispatch = bot.dispatch(slash("slow"));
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

  test("handlers that never respond get a fallback and errors stay private", async () => {
    const errors: unknown[] = [];
    const bot = app()
      .onError((error) => {
        errors.push(error);
      })
      .command("quiet", "Quiet", () => {})
      .command("broken", "Broken", () => {
        throw new Error("boom");
      });
    expect(await run(bot, slash("quiet"))).toMatchObject({
      data: { content: "This interaction did not produce a response." },
    });
    expect(await run(bot, slash("broken"))).toMatchObject({
      data: {
        content: "Something went wrong while handling this interaction.",
      },
    });
    expect(await run(bot, slash("missing"))).toMatchObject({
      type: 4,
      data: { flags: 64 },
    });
    expect(errors).toEqual([new Error("boom")]);
  });

  test("messages replace the built-in fallback replies", async () => {
    const bot = app({
      messages: {
        error: "Support: https://example.com/help",
        unavailable: "Gone.",
        noResponse: "Empty.",
      },
    })
      .onError(() => {})
      .command("quiet", "Quiet", () => {})
      .command("broken", "Broken", () => {
        throw new Error("boom");
      });
    expect(await run(bot, slash("quiet"))).toMatchObject({
      data: { content: "Empty." },
    });
    expect(await run(bot, slash("broken"))).toMatchObject({
      data: { content: "Support: https://example.com/help" },
    });
    expect(await run(bot, slash("missing"))).toMatchObject({
      data: { content: "Gone." },
    });
  });

  test("lifecycle hooks see the interaction and duration", async () => {
    const events: string[] = [];
    const durations: number[] = [];
    const nameOf = (interaction: { data: { name: string } }) =>
      interaction.data.name;
    const bot = app()
      .beforeHandle((interaction) => {
        events.push(`before:${nameOf(interaction as never)}`);
      })
      .afterHandle((interaction, durationMs) => {
        events.push(`after:${nameOf(interaction as never)}`);
        durations.push(durationMs);
      })
      .onError((error, interaction, durationMs) => {
        events.push(`error:${error instanceof Error ? error.message : "?"}`);
        expect(nameOf(interaction as never)).toBe("broken");
        durations.push(durationMs);
      })
      .command("ok", "Ok", async () => {
        await Bun.sleep(5);
        return "done";
      })
      .command("broken", "Broken", () => {
        throw new Error("boom");
      });
    expect(await run(bot, slash("ok"))).toMatchObject({
      data: { content: "done" },
    });
    expect(await run(bot, slash("broken"))).toMatchObject({
      data: {
        content: "Something went wrong while handling this interaction.",
      },
    });
    expect(events).toEqual([
      "before:ok",
      "after:ok",
      "before:broken",
      "error:boom",
      "after:broken",
    ]);
    expect(durations).toHaveLength(3);
    for (const ms of durations) expect(ms).toBeGreaterThanOrEqual(0);
    expect(durations[0]).toBeGreaterThanOrEqual(5);
  });

  test("applyHostDefaults sets autoDefer only when the app left it unset", async () => {
    const release = deferred<void>();
    const requests: unknown[] = [];
    const withDefault = new Discord({
      [restKey]: createREST({
        fetch: async (request) => {
          requests.push(await request.json());
          return Response.json(originalMessage);
        },
      }),
    })
      .applyHostDefaults({ autoDeferAfterMs: 5 })
      .command("slow", "Slow", async () => {
        await release.promise;
        return "done";
      });
    const deferredDispatch = withDefault.dispatch(slash("slow"));
    expect(await deferredDispatch.response).toEqual({
      type: 5,
      data: { flags: 64 },
    });
    release.resolve();
    await deferredDispatch.completion;
    expect(requests).toEqual([{ content: "done" }]);

    const userWins = app({ autoDeferAfterMs: 80 })
      .applyHostDefaults({ autoDeferAfterMs: 5 })
      .command("slow", "Slow", async () => {
        await Bun.sleep(20);
        return "done";
      });
    expect(await run(userWins, slash("slow"))).toMatchObject({
      type: 4,
      data: { content: "done" },
    });
  });

  test("guards concurrent acknowledgements", async () => {
    const failures: unknown[] = [];
    const bot = app()
      .onError((error) => {
        failures.push(error);
      })
      .command("ping", "Ping", async (c) => {
        const replies = await Promise.allSettled([
          c.reply("first"),
          c.reply("second"),
        ]);
        expect(replies[1]?.status).toBe("rejected");
        expect(c.user?.id).toBe(base.user.id);
      });
    expect(await run(bot, slash())).toMatchObject({
      data: { content: "first" },
    });
    expect(failures).toHaveLength(0);
  });

  test("rejects duplicate commands but separates context menus by type", async () => {
    const bot = app()
      .command("inspect", "Inspect", () => "slash")
      .user("inspect", (c) => {
        const data = c.interaction.data;
        return data.resolved.users[data.target_id]?.username ?? "missing";
      })
      .message({ name: "inspect" }, () => "message");
    expect(() => bot.command("inspect", "Again", () => "")).toThrow(
      "Duplicate command: inspect",
    );
    expect(
      await run(bot, {
        ...base,
        type: InteractionType.ApplicationCommand,
        data: {
          id: "1",
          name: "inspect",
          type: ApplicationCommandType.User,
          target_id: base.user.id,
          resolved: { users: { [base.user.id]: base.user } },
        },
      }),
    ).toEqual({ type: 4, data: { content: "test" } });
    expect(await run(bot, slash("inspect"))).toMatchObject({
      data: { content: "slash" },
    });
    expect(bot.commands.map(({ name, type }) => [name, type])).toEqual([
      ["inspect", 1],
      ["inspect", 2],
      ["inspect", 3],
    ]);
  });

  test("opens modals from commands", async () => {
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
    const bot = app().command("modal", "Modal", (c) => c.showModal(data));
    expect(await run(bot, slash("modal"))).toEqual({ type: 9, data });
  });
});

describe("autocomplete", () => {
  test("returns choices from the handler and exposes the focused option", async () => {
    const bot = app()
      .command(
        {
          name: "search",
          description: "Search",
          options: [
            { type: 3, name: "query", description: "Q", autocomplete: true },
          ],
        },
        () => "",
      )
      .autocomplete("search", (c) => [
        { name: `you typed ${c.focused?.value}`, value: "x" },
      ]);
    expect(
      await run(bot, {
        ...base,
        type: InteractionType.ApplicationCommandAutocomplete,
        data: {
          id: "1",
          name: "search",
          type: ApplicationCommandType.ChatInput,
          options: [{ type: 3, name: "query", value: "ab", focused: true }],
        },
      }),
    ).toEqual({
      type: 8,
      data: { choices: [{ name: "you typed ab", value: "x" }] },
    });
    expect(
      await run(bot, {
        ...base,
        type: InteractionType.ApplicationCommandAutocomplete,
        data: { id: "1", name: "other", type: 1, options: [] },
      }),
    ).toEqual({ type: 8, data: { choices: [] } });
  });
});

describe("components and modals", () => {
  test("routes string templates, exact IDs first, with typed params", async () => {
    const seen: string[] = [];
    const bot = app()
      .component("approve:{itemId}", async (c) => {
        seen.push(`pattern ${c.params.itemId}`);
        await c.deferUpdate();
      })
      .component("approve:all", async (c) => {
        expect(c.params).toEqual({});
        seen.push("exact");
        await c.deferUpdate();
      })
      .component(createCustomId("reject:{itemId}"), (c) =>
        c.update(`rejected ${c.params.itemId}`),
      );
    for (const id of ["approve:123", "approve:all"])
      expect(await run(bot, click(id))).toEqual({ type: 6 });
    expect(await run(bot, click("reject:9"))).toEqual({
      type: 7,
      data: { content: "rejected 9" },
    });
    expect(seen).toEqual(["pattern 123", "exact"]);
    for (const id of ["approve", "approve:", "approve:1:2", "other:1"])
      expect(await run(bot, click(id))).toMatchObject({ data: { flags: 64 } });
  });

  test("reads modal fields and template params", async () => {
    const bot = app().modal(
      "rename:{guildId}:{itemId}",
      (c) => `${c.params.guildId}/${c.params.itemId}=${c.text("name")}`,
    );
    expect(
      await run(bot, {
        ...base,
        type: InteractionType.ModalSubmit,
        data: {
          custom_id: "rename:g:i",
          components: [
            {
              type: ComponentType.Label,
              component: {
                type: ComponentType.TextInput,
                custom_id: "name",
                value: "new",
              },
            },
          ],
        },
      }),
    ).toMatchObject({ type: 4, data: { content: "g/i=new" } });
  });

  test("rejects duplicate or overlapping templates per kind", () => {
    const bot = app()
      .component("approve:{itemId}", () => {})
      .component("approve:{a}:{b}", () => {})
      .modal("approve:{itemId}", () => {});
    expect(() => bot.component("approve:{itemId}", () => {})).toThrow(
      "Duplicate component: approve:{itemId}",
    );
    expect(() => bot.component("{action}:{itemId}", () => {})).toThrow(
      "Overlapping component patterns",
    );
    expect(() => bot.modal("{action}:1", () => {})).toThrow(
      "Overlapping modal patterns: approve:{itemId} and {action}:1",
    );
    expect(() => bot.component("a::{id}", () => {})).toThrow();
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
    expect(() => createCustomId(`${"a".repeat(99)}:{id}`)).toThrow(
      "[INVALID_CUSTOM_ID_TEMPLATE]",
    );
    const long = createCustomId(`${"a".repeat(97)}:{id}`);
    expect(long.id({ id: "xx" })).toHaveLength(100);
    expect(() => long.id({ id: "xxx" })).toThrow("[INVALID_CUSTOM_ID]");
    const approve = createCustomId("approve:{itemId}");
    expect(() => approve.id({ itemId: "" })).toThrow("Missing");
    expect(() => approve.id({ itemId: "a:b" })).toThrow(":");
    expect(approve.match("approve:a")).toEqual({ itemId: "a" });
  });
});

describe("route", () => {
  test("merges another app's handlers in registration order", async () => {
    const admin = new Discord()
      .command("ban", "Ban", () => "banned")
      .component("unban:{id}", (c) => c.update(`unbanned ${c.params.id}`));
    const bot = app()
      .command("ping", "Ping", () => "Pong!")
      .route(admin);
    expect(bot.commands.map((command) => command.name)).toEqual([
      "ping",
      "ban",
    ]);
    expect(await run(bot, slash("ban"))).toMatchObject({
      data: { content: "banned" },
    });
    expect(await run(bot, click("unban:7"))).toMatchObject({
      type: 7,
      data: { content: "unbanned 7" },
    });
    // The merged app uses its own REST client, not the sub-app's.
    expect(() =>
      app()
        .command("ban", "x", () => "")
        .route(admin),
    ).toThrow("Duplicate command: ban");
  });
});

describe("contexts", () => {
  test("rejects changing deferred privacy or sending a second acknowledgement", async () => {
    const responses: unknown[] = [];
    const ctx = new CommandContext(slash(), noNetwork(), async (body) => {
      responses.push(body);
    });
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
    const ctx = new CommandContext(slash(), rest, async () => {});
    await ctx.defer(true);
    await ctx.reply({ content: "done", flags: 4 });
  });

  test("exposes locale, guild locale, and entitlement helpers", async () => {
    const skuPro = "300000000000000001";
    const skuOld = "300000000000000002";
    const interaction = {
      ...slash(),
      locale: Locale.French,
      guild_locale: Locale.German,
      entitlements: [
        entitlement(skuPro),
        entitlement(skuOld, { deleted: true }),
      ],
    };
    const responses: unknown[] = [];
    const ctx = new CommandContext(interaction, noNetwork(), async (body) => {
      responses.push(body);
    });
    expect(ctx.locale).toBe(Locale.French);
    expect(ctx.guildLocale).toBe(Locale.German);
    expect(ctx.entitlements).toHaveLength(2);
    expect(ctx.hasEntitlement(skuPro)).toBe(true);
    expect(ctx.hasEntitlement(skuOld)).toBe(false);
    expect(ctx.hasEntitlement("300000000000000099")).toBe(false);
    expect(await ctx.requireEntitlement(skuPro)).toBe(true);
    expect(responses).toEqual([]);

    const locked = new CommandContext(slash(), noNetwork(), async (body) => {
      responses.push(body);
    });
    expect(
      await locked.requireEntitlement(skuPro, { content: "Buy pro" }),
    ).toBe(false);
    expect(responses).toEqual([
      {
        type: 4,
        data: {
          content: "Buy pro",
          flags: 64,
          components: [
            {
              type: 1,
              components: [{ type: 2, style: 6, sku_id: skuPro }],
            },
          ],
        },
      },
    ]);
  });
});

describe("command sync", () => {
  test("syncs global/guild definitions and resolves the application ID when absent", async () => {
    const requests: { method: string; path: string; body?: unknown }[] = [];
    const rest = createREST({
      token: "token",
      fetch: async (request) => {
        const path = new URL(request.url).pathname;
        requests.push({
          method: request.method,
          path,
          ...(request.method === "PUT" ? { body: await request.json() } : {}),
        });
        return Response.json(
          request.method === "GET" ? { id: "100000000000000009" } : [],
        );
      },
    });
    const bot = new Discord({ [restKey]: rest }).command(
      "ping",
      "Ping",
      () => "",
    );
    const previous = process.env.APPLICATION_ID;
    delete process.env.APPLICATION_ID;
    try {
      await syncCommands(rest, bot.commands);
      await syncCommands(rest, bot.commands, {
        applicationId: "1",
        guildId: "2",
      });
    } finally {
      if (previous !== undefined) process.env.APPLICATION_ID = previous;
    }
    const body = [{ name: "ping", description: "Ping", type: 1, options: [] }];
    expect(requests).toEqual([
      { method: "GET", path: "/api/v10/applications/@me" },
      {
        method: "PUT",
        path: "/api/v10/applications/100000000000000009/commands",
        body,
      },
      {
        method: "PUT",
        path: "/api/v10/applications/1/guilds/2/commands",
        body,
      },
    ]);
  });
});
