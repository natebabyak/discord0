import type * as RootSchema from "discord0";
import type * as SubpathSchema from "discord0/schema";

// Compile-only contract checks: bun check must reject each marked invalid use.
import {
  ApplicationCommandOptionType,
  createCommand,
  createREST,
  createTask,
  type InferOptions,
} from "../src";
import { countSchema } from "./fixtures";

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

  createCommand({ name: "typed", description: "Typed" })
    .options([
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
    ])
    .handler(({ input }) => {
      const choice: "rock" | "paper" = input.choice;
      const optional: boolean | undefined = input.enabled;
      const required: number = input.count;
      // @ts-expect-error Optional values need narrowing.
      const missing: boolean = input.enabled;
      // @ts-expect-error Choices preserve literals.
      const wrong: "scissors" = input.choice;
      // @ts-expect-error Unknown options are not accessible.
      void input.unknown;
      void [choice, optional, required, missing, wrong];
    });
  createCommand({ name: "schema", description: "Schema" })
    .validator(countSchema)
    .handler(({ input }) => {
      const transformed: number = input.count;
      // @ts-expect-error Schema output, rather than raw input, is inferred.
      const raw: string = input.count;
      void [transformed, raw];
    });
  createTask({ expression: "* * * * *" })
    .validator(countSchema)
    .handler(({ input }) => {
      const transformed: number = input.count;
      // @ts-expect-error Schema output is a number.
      const raw: string = input.count;
      void [transformed, raw];
    });
  createTask({ expression: "* * * * *" }).handler(({ input }) => {
    const empty: undefined = input;
    void empty;
  });
  createCommand({ name: "Inspect", type: 2 }).handler(({ ctx }) => {
    const users = ctx.interaction.data.resolved.users;
    // @ts-expect-error User menus resolve users rather than messages.
    void ctx.interaction.data.resolved.messages;
    void users;
  });
  // @ts-expect-error Context menus do not have slash command options.
  createCommand({ name: "Inspect", type: 2 }).options([]);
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
