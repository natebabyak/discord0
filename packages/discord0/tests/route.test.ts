import { describe, expect, test } from "bun:test";

import {
  type APIApplicationCommandAutocompleteInteraction,
  type APIApplicationCommandInteractionDataOption,
  ApplicationCommandOptionType,
  ApplicationCommandType,
  ComponentType,
  InteractionType,
} from "discord-api-types/v10";

import { Discord } from "../src";
import { createREST } from "../src/rest/create-rest";
import { restKey } from "../src/rest/internal";
import { base, channel, originalMessage, slash } from "./fixtures";

const app = () =>
  new Discord({
    [restKey]: createREST({
      fetch: async () => {
        throw new Error("Unexpected network call");
      },
    }),
  });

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

/** `/ticket open reason:x` as Discord sends it. */
function sub(
  path: string,
  options: APIApplicationCommandInteractionDataOption[] = [],
) {
  const [root, ...rest] = path.split(" ");
  let nested = options;
  for (const [index, name] of rest.reverse().entries())
    nested = [
      {
        type:
          index === 0
            ? ApplicationCommandOptionType.Subcommand
            : ApplicationCommandOptionType.SubcommandGroup,
        name,
        options: nested,
      } as APIApplicationCommandInteractionDataOption,
    ];
  return slash(root, nested);
}

function autocomplete(
  path: string,
  focused: APIApplicationCommandInteractionDataOption,
) {
  const { data } = sub(path, [focused]);
  return {
    ...base,
    type: InteractionType.ApplicationCommandAutocomplete as const,
    data: data as APIApplicationCommandAutocompleteInteraction["data"],
  };
}

function tickets() {
  return new Discord()
    .command(
      {
        name: "open",
        description: "Open a ticket",
        options: [
          {
            type: ApplicationCommandOptionType.String,
            name: "reason",
            description: "Why",
            required: true,
            autocomplete: true,
          },
        ],
      },
      (c) => `Opened: ${c.options.reason}`,
    )
    .command("close", "Close a ticket", () => "Closed")
    .autocomplete("open", (c) => [
      { name: `reason ${c.focused?.value}`, value: "r" },
    ])
    .component("ticket-close:{id}", (c) => c.update(`Closed ${c.params.id}`));
}

describe("route with a name", () => {
  test("mounts a sub-app's commands as subcommands", async () => {
    const bot = app()
      .command("ping", "Replies with Pong!", () => "Pong!")
      .route("ticket", "Manage tickets", tickets());
    expect(bot.commands).toEqual([
      { name: "ping", description: "Replies with Pong!", type: 1, options: [] },
      {
        name: "ticket",
        description: "Manage tickets",
        type: 1,
        options: [
          {
            type: 1,
            name: "open",
            description: "Open a ticket",
            options: [
              {
                type: 3,
                name: "reason",
                description: "Why",
                required: true,
                autocomplete: true,
              },
            ],
          },
          {
            type: 1,
            name: "close",
            description: "Close a ticket",
            options: [],
          },
        ],
      },
    ]);
    expect(await run(bot, slash("ping"))).toMatchObject({
      data: { content: "Pong!" },
    });
    expect(
      await run(
        bot,
        sub("ticket open", [{ type: 3, name: "reason", value: "bug" }]),
      ),
    ).toMatchObject({ data: { content: "Opened: bug" } });
    expect(await run(bot, sub("ticket close"))).toMatchObject({
      data: { content: "Closed" },
    });
    // Components keep their custom IDs.
    expect(await run(bot, click("ticket-close:7"))).toMatchObject({
      type: 7,
      data: { content: "Closed 7" },
    });
    // The bare command, or a missing subcommand, is not routed.
    for (const interaction of [
      slash("ticket"),
      sub("ticket nope"),
      slash("open"),
    ])
      expect(await run(bot, interaction)).toMatchObject({
        data: { content: "This interaction is no longer available." },
      });
  });

  test("parses only the leaf's options and validates them", async () => {
    const errors: unknown[] = [];
    const bot = app()
      .route("ticket", "Manage tickets", tickets())
      .onError((error) => errors.push(error));
    expect(await run(bot, sub("ticket open"))).toMatchObject({
      data: { flags: 64 },
    });
    expect(String(errors[0])).toContain("Missing option: reason");
  });

  test("the config form carries top-level fields", () => {
    const bot = app().route(
      {
        name: "ticket",
        description: "Manage tickets",
        default_member_permissions: 8,
        name_localizations: { fr: "billet" },
      },
      tickets(),
    );
    expect(bot.commands[0]).toMatchObject({
      name: "ticket",
      default_member_permissions: 8,
      name_localizations: { fr: "billet" },
      type: 1,
    });
  });

  test("nested sub-apps become subcommand groups", async () => {
    const admin = new Discord()
      .command(
        {
          name: "ban",
          description: "Ban a user",
          options: [
            {
              type: ApplicationCommandOptionType.String,
              name: "user",
              description: "Who",
              required: true,
              autocomplete: true,
            },
          ],
        },
        (c) => `Banned ${c.options.user}`,
      )
      .autocomplete("ban", (c) => [
        { name: `${c.focused?.name}=${c.focused?.value}`, value: "x" },
      ]);
    const ticket = tickets().route("admin", "Ticket admin", admin);
    const bot = app().route("ticket", "Manage tickets", ticket);
    expect(bot.commands[0]?.options?.[2]).toEqual({
      type: 2,
      name: "admin",
      description: "Ticket admin",
      options: [
        {
          type: 1,
          name: "ban",
          description: "Ban a user",
          options: [
            {
              type: 3,
              name: "user",
              description: "Who",
              required: true,
              autocomplete: true,
            },
          ],
        },
      ],
    });
    expect(
      await run(
        bot,
        sub("ticket admin ban", [{ type: 3, name: "user", value: "u1" }]),
      ),
    ).toMatchObject({ data: { content: "Banned u1" } });
    expect(
      await run(
        bot,
        autocomplete("ticket admin ban", {
          type: 3,
          name: "user",
          value: "ab",
          focused: true,
        }),
      ),
    ).toEqual({
      type: 8,
      data: { choices: [{ name: "user=ab", value: "x" }] },
    });
    expect(
      await run(
        bot,
        autocomplete("ticket open", {
          type: 3,
          name: "reason",
          value: "b",
          focused: true,
        }),
      ),
    ).toEqual({
      type: 8,
      data: { choices: [{ name: "reason b", value: "r" }] },
    });
    // The unmounted relative name no longer matches.
    expect(
      await run(
        bot,
        autocomplete("ban", {
          type: 3,
          name: "user",
          value: "",
          focused: true,
        }),
      ),
    ).toEqual({ type: 8, data: { choices: [] } });
  });

  test("a sub-app still routes on its own before it is mounted", async () => {
    expect(await run(tickets(), sub("close"))).toMatchObject({
      data: { content: "Closed" },
    });
  });

  test("top-level commands that define subcommands still route", async () => {
    const bot = app().command(
      {
        name: "tag",
        description: "Tags",
        options: [
          {
            type: ApplicationCommandOptionType.Subcommand,
            name: "get",
            description: "Get",
            options: [
              {
                type: ApplicationCommandOptionType.String,
                name: "name",
                description: "Name",
              },
            ],
          },
        ],
      },
      (c) => JSON.stringify(c.options),
    );
    expect(
      await run(bot, sub("tag get", [{ type: 3, name: "name", value: "x" }])),
    ).toMatchObject({ data: { content: '{"get":{"name":"x"}}' } });
  });
});

describe("sealing", () => {
  test("registering on a mounted sub-app throws", () => {
    const feature = tickets();
    app().route("ticket", "Manage tickets", feature);
    const message = 'mounted with route("ticket")';
    expect(() => feature.command("late", "Late", () => "")).toThrow(message);
    expect(() => feature.user("Late", () => {})).toThrow(message);
    expect(() => feature.message("Late", () => {})).toThrow(message);
    expect(() => feature.autocomplete("late", () => [])).toThrow(message);
    expect(() => feature.component("late", () => {})).toThrow(message);
    expect(() => feature.modal("late", () => {})).toThrow(message);
    expect(() => feature.onError(() => {})).toThrow(message);
    expect(() => feature.route(new Discord())).toThrow(message);
    expect(() =>
      new Discord().route(new Discord().command("a", "A", () => "")),
    ).not.toThrow();
  });

  test("a sealed sub-app can still be mounted again", () => {
    const feature = tickets();
    app().route("ticket", "Tickets", feature);
    expect(app().route("support", "Support", feature).commands[0]?.name).toBe(
      "support",
    );
  });

  test("an unnamed mount seals too", () => {
    const feature = new Discord().command("a", "A", () => "");
    app().route(feature);
    expect(() => feature.command("b", "B", () => "")).toThrow(
      "mounted with route()",
    );
  });
});

describe("mount validation", () => {
  const leaf = (name: string) => new Discord().command(name, "D", () => "");

  test("rejects invalid names and descriptions", () => {
    expect(() => app().route("Ticket", "Tickets", tickets())).toThrow(
      'route("Ticket"): Invalid command name "Ticket"',
    );
    expect(() => app().route("ticket", "", tickets())).toThrow(
      'route("ticket"): /ticket needs a description',
    );
    expect(() => app().route("ticket", "x".repeat(101), tickets())).toThrow(
      "1-100 characters",
    );
    expect(() => app().route("ticket", "Tickets", leaf("Open"))).toThrow(
      'route("ticket"): Invalid /ticket Open name',
    );
    expect(() =>
      app().route(
        "ticket",
        "Tickets",
        new Discord().command({ name: "open", description: "" }, () => ""),
      ),
    ).toThrow("/ticket open needs a description");
    expect(() => app().route("ticket", "Tickets", new Discord())).toThrow(
      "/ticket needs at least one subcommand",
    );
  });

  test("rejects duplicate full paths", () => {
    const bot = app().route("ticket", "Tickets", tickets());
    expect(() => bot.route("ticket", "Again", tickets())).toThrow(
      'route("ticket"): Duplicate command: ticket',
    );
    expect(() => bot.command("ticket", "Plain", () => "")).toThrow(
      "Duplicate command: ticket",
    );
    expect(() =>
      app()
        .command("ban", "x", () => "")
        .route(leaf("ban")),
    ).toThrow("route(): Duplicate command: ban");
    const nested = new Discord().route("admin", "Admin", leaf("ban"));
    expect(() => nested.command("admin", "Clash", () => "")).toThrow(
      "Duplicate command: admin",
    );
    expect(() =>
      app()
        .autocomplete("ticket open", () => [])
        .route("ticket", "Tickets", tickets()),
    ).toThrow('route("ticket"): Duplicate autocomplete: ticket open');
    expect(() =>
      app()
        .component("ticket-close:{x}", () => {})
        .route("ticket", "Tickets", tickets()),
    ).toThrow(
      'route("ticket"): Overlapping component patterns: ticket-close:{x} and ticket-close:{id}',
    );
  });

  test("a failed mount changes nothing", () => {
    const bot = app().component("ticket-close:{id}", () => {});
    expect(() => bot.route("ticket", "Tickets", tickets())).toThrow();
    expect(bot.commands).toEqual([]);
    // The rejected sub-app is not sealed.
    const feature = tickets();
    expect(() => bot.route("ticket", "Tickets", feature)).toThrow();
    expect(() => feature.command("more", "More", () => "")).not.toThrow();
  });

  test("allows 25 subcommands per level", () => {
    const many = (count: number) => {
      const feature = new Discord();
      for (let index = 0; index < count; index++)
        feature.command(`c${index}`, "D", () => "");
      return feature;
    };
    expect(() => app().route("big", "Big", many(25))).not.toThrow();
    expect(() => app().route("big", "Big", many(26))).toThrow(
      'route("big"): /big has 26 subcommands and groups; Discord allows 25',
    );
    expect(() =>
      app().route("big", "Big", new Discord().route("group", "G", many(26))),
    ).toThrow("/group has 26 subcommands");
  });

  test("rejects a third level of nesting", () => {
    const inner = new Discord().route("c", "C", leaf("d"));
    const middle = new Discord().route("b", "B", inner);
    expect(() => app().route("a", "A", middle)).toThrow(
      'route("a"): /a b would nest too deeply',
    );
    expect(() => app().route(middle)).not.toThrow();
    expect(() =>
      app().route(
        "a",
        "A",
        new Discord().command(
          {
            name: "b",
            description: "B",
            options: [
              {
                type: ApplicationCommandOptionType.Subcommand,
                name: "c",
                description: "C",
              },
            ],
          },
          () => "",
        ),
      ),
    ).toThrow("/a b defines its own subcommands");
  });

  test("rejects context menus under a name but merges them without one", () => {
    const menus = new Discord()
      .command("a", "A", () => "")
      .user("Inspect", () => {});
    expect(() => app().route("x", "X", menus)).toThrow(
      'route("x"): The sub-app has context menu commands (Inspect)',
    );
    const bot = app().route(new Discord().message("Quote", () => {}));
    expect(bot.commands).toEqual([{ name: "Quote", type: 3 }]);
  });

  test("rejects top-level-only fields on subcommands", () => {
    const feature = new Discord().command(
      { name: "open", description: "Open", default_member_permissions: 8 },
      () => "",
    );
    expect(() => app().route("ticket", "Tickets", feature)).toThrow(
      "/ticket open sets default_member_permissions",
    );
  });

  test("rejects sub-apps with their own settings", () => {
    expect(() =>
      app().route(
        "x",
        "X",
        new Discord({ autoDeferAfterMs: 100 }).command("a", "A", () => ""),
      ),
    ).toThrow('route("x"): The sub-app was built with constructor options');
    expect(() => app().route(leaf("a").onError(() => {}))).toThrow(
      "route(): The sub-app sets lifecycle hooks",
    );
    expect(() => app().route(leaf("b").beforeHandle(() => {}))).toThrow(
      "route(): The sub-app sets lifecycle hooks",
    );
    expect(() => app().route(leaf("c").afterHandle(() => {}))).toThrow(
      "route(): The sub-app sets lifecycle hooks",
    );
    const bot = app();
    expect(() => bot.route(bot)).toThrow("route(): An app cannot mount itself");
  });

  test("checks the command count and character budget", () => {
    const top = app();
    for (let index = 0; index < 100; index++)
      top.command(`c${index}`, "D", () => "");
    expect(() => top.route(leaf("extra"))).toThrow(
      "route(): 101 slash commands exceed Discord's limit of 100",
    );
    expect(() => top.command("extra", "D", () => "")).toThrow(
      "101 slash commands",
    );
    const menus = app();
    for (let index = 0; index < 15; index++) menus.user(`U${index}`, () => {});
    expect(() => menus.user("U15", () => {})).toThrow(
      "16 user commands exceed Discord's limit of 15",
    );

    const wide = new Discord();
    for (let index = 0; index < 25; index++)
      wide.command(
        {
          name: `c${index}`,
          description: "d".repeat(100),
          options: [
            {
              type: ApplicationCommandOptionType.String,
              name: "o",
              description: "d".repeat(100),
              choices: [
                { name: "n", value: "v".repeat(100) },
                { name: "m", value: "w".repeat(100) },
              ],
            },
          ],
        },
        () => "",
      );
    expect(() => app().route("wide", "Wide", wide)).toThrow(
      /\/wide uses \d+ characters .* Discord allows 8000/,
    );
  });

  test("the mounted command type is chat input", () => {
    expect(app().route("ticket", "T", tickets()).commands[0]?.type).toBe(
      ApplicationCommandType.ChatInput,
    );
  });
});
