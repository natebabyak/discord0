import * as Public from "discord0";
import type * as SubpathOpenAPI from "discord0/openapi";

// Compile-only contract checks: bun check must reject each marked invalid use.
import {
  ApplicationCommandOptionType,
  type CommandConfig,
  Discord,
  type InferOptions,
  type LocalizationMap,
} from "../src";
import type * as SourceOpenAPI from "../src/generated/discord-api";
import { createREST } from "../src/rest/create-rest";

// The discord0/openapi subpath exposes every generated OpenAPI type.
type Assert<Value extends true> = Value;
type Same<Left, Right> = [Left] extends [Right]
  ? [Right] extends [Left]
    ? true
    : false
  : false;
export type OpenAPIContracts = [
  Assert<Same<SourceOpenAPI.paths, SubpathOpenAPI.paths>>,
  Assert<Same<SourceOpenAPI.components, SubpathOpenAPI.components>>,
  Assert<Same<SourceOpenAPI.operations, SubpathOpenAPI.operations>>,
  Assert<Same<SourceOpenAPI.webhooks, SubpathOpenAPI.webhooks>>,
  Assert<Same<SourceOpenAPI.$defs, SubpathOpenAPI.$defs>>,
];

export function typeContracts() {
  const rest = createREST();
  // @ts-expect-error Invalid route.
  void rest.GET("/made-up");
  // @ts-expect-error Required path parameters cannot be omitted.
  void rest.GET("/channels/{channel_id}");
  void rest.POST("/channels/{channel_id}/messages", {
    params: { path: { channel_id: "1" } },
    // @ts-expect-error Invalid message body.
    body: { content: 123 },
  });
  void rest.GET("/channels/{channel_id}", {
    // @ts-expect-error IDs are strings.
    params: { path: { channel_id: 123 } },
  });

  const app = new Discord();
  app.command(
    {
      name: "typed",
      description: "Typed",
      options: [
        {
          type: ApplicationCommandOptionType.String,
          name: "choice",
          description: "Choice",
          required: true,
          choices: [
            { name: "Rock", value: "rock" },
            { name: "Paper", value: "paper" },
          ],
        },
        {
          type: ApplicationCommandOptionType.Boolean,
          name: "enabled",
          description: "Enabled",
        },
        {
          type: ApplicationCommandOptionType.Integer,
          name: "count",
          description: "Count",
          required: true,
        },
      ],
    },
    (c) => {
      const choice: "rock" | "paper" = c.options.choice;
      const optional: boolean | undefined = c.options.enabled;
      const required: number = c.options.count;
      // @ts-expect-error Optional values need narrowing.
      const missing: boolean = c.options.enabled;
      // @ts-expect-error Choices preserve literals.
      const wrong: "scissors" = c.options.choice;
      // @ts-expect-error Unknown options are not accessible.
      void c.options.unknown;
      void [choice, optional, required, missing, wrong];
      return choice;
    },
  );
  app.command("simple", "Simple", (c) => {
    // @ts-expect-error Commands without options have no option values.
    void c.options.anything;
    return { content: "objects reply too" };
  });
  // @ts-expect-error Handlers return a message or nothing.
  app.command("bad", "Bad", () => 123);
  app.user("Inspect", (c) => {
    const users = c.interaction.data.resolved.users;
    // @ts-expect-error User menus resolve users rather than messages.
    void c.interaction.data.resolved.messages;
    void users;
  });
  app.message("Quote", (c) => {
    void c.interaction.data.resolved.messages;
  });
  app.autocomplete("typed", () => [{ name: "a", value: "a" }]);
  // @ts-expect-error Autocomplete returns choices, not messages.
  app.autocomplete("typed", () => "nope");
  // A mounted feature's handlers keep the flat, typed options of a top-level command.
  const tickets = new Discord()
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
          },
          {
            type: ApplicationCommandOptionType.String,
            name: "priority",
            description: "Priority",
            choices: [
              { name: "Low", value: "low" },
              { name: "High", value: "high" },
            ],
          },
        ],
      },
      (c) => {
        const reason: string = c.options.reason;
        const priority: "low" | "high" | undefined = c.options.priority;
        // @ts-expect-error Choices preserve literals.
        const wrong: "urgent" | undefined = c.options.priority;
        // @ts-expect-error Options are flat, not nested under the subcommand.
        void c.options.open;
        void [reason, priority, wrong];
        return reason;
      },
    )
    .command("close", "Close a ticket", () => "Closed");
  app.route("ticket", "Manage tickets", tickets);
  app.route(
    { name: "support", description: "Support", default_member_permissions: 8 },
    tickets,
  );
  app.route(tickets);
  // @ts-expect-error A mount needs a description.
  app.route("ticket", tickets);
  // @ts-expect-error A mount's options come from the sub-app.
  app.route({ name: "x", description: "X", options: [] }, tickets);
  const optional: InferOptions<
    [
      {
        type: ApplicationCommandOptionType.String;
        name: "text";
        description: "Text";
      },
    ]
  > = {};
  void optional;

  const localizations: LocalizationMap = {
    "en-US": "Ping",
    fr: "Pingue",
  };
  const localized: CommandConfig = {
    name: "ping",
    description: "Ping",
    name_localizations: localizations,
    description_localizations: { "en-GB": "Pong check" },
    options: [
      {
        type: ApplicationCommandOptionType.String,
        name: "text",
        description: "Text",
        name_localizations: { ja: "テキスト" },
        choices: [
          {
            name: "One",
            value: "one",
            name_localizations: { de: "Eins" },
          },
        ],
      },
    ],
  };
  void localized;
  // @ts-expect-error Locale keys use hyphens (`en-US`), not underscores.
  const badLocale: LocalizationMap = { en_US: "Ping" };
  void badLocale;
  app.command(
    {
      name: "greet",
      description: "Greet",
      // @ts-expect-error Unknown locale keys are rejected.
      name_localizations: { en_US: "Greet" },
    },
    () => "hi",
  );
  app.command("locale", "Locale", (c) => {
    const locale: string = c.locale;
    const guildLocale: string | undefined = c.guildLocale;
    const entitled: boolean = c.hasEntitlement("sku");
    void c.entitlements;
    void [locale, guildLocale, entitled];
  });
}

// Apps and handler contexts expose the same typed REST surface.
// RateLimitStore is public so apps can share state across isolates.
export function internalRESTContracts(
  client: Public.DiscordREST,
  // @ts-expect-error Not exported.
  _options: Public.RESTOptions,
  // @ts-expect-error Not exported.
  _limits: Public.RateLimitOptions,
  store: Public.RateLimitStore,
) {
  // @ts-expect-error Not exported.
  void Public.createREST;
  void Public.DiscordAPIError;
  const app = new Public.Discord({ rateLimitStore: store });
  const rest: typeof client = app.rest;
  app
    .command("ping", "Ping", () => "Pong")
    .afterHandle(async () => {
      await Promise.resolve();
    });
  app.command("api", "Typed REST", async (c) => {
    await c.rest.GET("/applications/@me");
  });
  void rest;
  // @ts-expect-error Nor do the options.
  void new Public.Discord({ rest: {} });
  void new Public.Discord({ rateLimitStore: store });
  void new Public.MemoryRateLimitStore();
}
