import type * as SubpathSchema from "discord0/schema";

// Compile-only contract checks: bun check must reject each marked invalid use.
import {
  ApplicationCommandOptionType,
  createREST,
  Discord,
  type InferOptions,
} from "../src";
import type * as RootSchema from "../src/generated/discord-api";

// Every schema export remains available from the root without runtime imports.
type Assert<Value extends true> = Value;
type Same<Left, Right> = [Left] extends [Right]
  ? [Right] extends [Left]
    ? true
    : false
  : false;
export type SchemaContracts = [
  Assert<Same<RootSchema.paths, SubpathSchema.paths>>,
  Assert<Same<RootSchema.components, SubpathSchema.components>>,
  Assert<Same<RootSchema.operations, SubpathSchema.operations>>,
  Assert<Same<RootSchema.webhooks, SubpathSchema.webhooks>>,
  Assert<Same<RootSchema.$defs, SubpathSchema.$defs>>,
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
}
