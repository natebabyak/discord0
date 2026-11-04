import { describe, expect, test } from "bun:test";

import {
  ButtonStyle,
  CommandInteractionContext,
  ComponentInteractionContext,
  type ComponentMessageOptions,
  createActionRow,
  createButton,
  createChannelSelect,
  createComponentMessage,
  createContainer,
  createFile,
  createMediaGallery,
  createMentionableSelect,
  createREST,
  createRoleSelect,
  createSection,
  createSeparator,
  createStringSelect,
  createTextDisplay,
  createThumbnail,
  createUserSelect,
  type MessageComponent,
  MessageFlags,
} from "discord0";
import { createComponentMessage as subpathMessage } from "discord0/components";

import { base, originalMessage, slash } from "./fixtures";

const button = (custom_id = "confirm") =>
  createButton({ custom_id, label: "Confirm" });

describe("Components v2 factories", () => {
  test("composes reusable layouts into plain Discord payloads", () => {
    const card = createContainer(
      [
        createSection(
          [createTextDisplay("# Review")],
          createThumbnail("https://example.com/icon.png", {
            description: "Project icon",
          }),
        ),
        createSeparator({ spacing: 2, divider: false }),
        createMediaGallery([
          "https://example.com/image.png",
          { media: { url: "attachment://preview.png" }, spoiler: true },
        ]),
        createFile("attachment://report.pdf"),
        createActionRow([
          button(),
          createButton({
            style: ButtonStyle.Link,
            label: "Docs",
            url: "https://example.com",
          }),
        ]),
      ],
      { accent_color: 0x5865f2 },
    );
    const payload = createComponentMessage([card], {
      flags: MessageFlags.SuppressNotifications,
      allowed_mentions: { parse: [] },
    });
    expect(subpathMessage).toBe(createComponentMessage);
    expect(JSON.parse(JSON.stringify(payload))).toEqual({
      flags: 32768 | 4096,
      allowed_mentions: { parse: [] },
      components: [
        {
          type: 17,
          accent_color: 0x5865f2,
          components: [
            {
              type: 9,
              components: [{ type: 10, content: "# Review" }],
              accessory: {
                type: 11,
                media: { url: "https://example.com/icon.png" },
                description: "Project icon",
              },
            },
            { type: 14, spacing: 2, divider: false },
            {
              type: 12,
              items: [
                { media: { url: "https://example.com/image.png" } },
                { media: { url: "attachment://preview.png" }, spoiler: true },
              ],
            },
            { type: 13, file: { url: "attachment://report.pdf" } },
            {
              type: 1,
              components: [
                { type: 2, style: 1, custom_id: "confirm", label: "Confirm" },
                {
                  type: 2,
                  style: 5,
                  label: "Docs",
                  url: "https://example.com",
                },
              ],
            },
          ],
        },
      ],
    });
  });

  test("copies inputs at every composition boundary", () => {
    const options = [{ label: "One", value: "one", emoji: { name: "1️⃣" } }];
    const select = createStringSelect("choose", options);
    const row = createActionRow([select]);
    const mentions = { parse: [] };
    const first = createComponentMessage([row], { allowed_mentions: mentions });
    const second = createComponentMessage([row]);
    options[0]!.emoji.name = "changed";
    select.options[0]!.label = "changed";
    row.components.length = 0;
    first.components.length = 0;
    expect(second.components).toEqual([
      {
        type: 1,
        components: [
          {
            type: 3,
            custom_id: "choose",
            options: [{ label: "One", value: "one", emoji: { name: "1️⃣" } }],
          },
        ],
      },
    ]);
    expect(first.allowed_mentions).not.toBe(mentions);
  });

  test("supports every select type, defaults, and premium buttons", () => {
    const selects = [
      createStringSelect("strings", [{ label: "A", value: "a" }], {
        min_values: 0,
      }),
      createUserSelect("users", {
        default_values: [{ id: "123", type: "user" }],
      }),
      createRoleSelect("roles", {
        default_values: [{ id: "123", type: "role" }],
      }),
      createMentionableSelect("mentions", {
        max_values: 2,
        default_values: [
          { id: "123", type: "user" },
          { id: "456", type: "role" },
        ],
      }),
      createChannelSelect("channels", {
        channel_types: [0],
        default_values: [{ id: "123", type: "channel" }],
      }),
    ];
    expect(
      createComponentMessage(selects.map((select) => createActionRow([select])))
        .components,
    ).toHaveLength(5);
    expect(selects.map((select) => select.type)).toEqual([3, 5, 6, 7, 8]);
    expect(createButton({ style: ButtonStyle.Premium, sku_id: "123" })).toEqual(
      { type: 2, style: 6, sku_id: "123" },
    );
    expect(
      createButton({ custom_id: "emoji", emoji: { name: "👍" } }).style,
    ).toBe(1);
  });

  test.each([
    () => createActionRow([]),
    () =>
      createActionRow(Array.from({ length: 6 }, (_, i) => button(String(i)))),
    () => createSection([], button()),
    () =>
      createSection(
        Array.from({ length: 4 }, () => createTextDisplay("text")),
        button(),
      ),
    () => createContainer([]),
    () =>
      createContainer([createTextDisplay("text")], { accent_color: 0x1000000 }),
    () => createTextDisplay(""),
    () => createTextDisplay("x".repeat(4001)),
    () => createButton({ custom_id: "", label: "Bad" }),
    () => createButton({ custom_id: "x".repeat(101), label: "Bad" }),
    () => createButton({ custom_id: "bad", label: "x".repeat(81) }),
    () => createButton({ custom_id: "bad" }),
    () => createButton({ style: ButtonStyle.Link, label: "Bad", url: "" }),
    () => createButton({ style: ButtonStyle.Premium, sku_id: "" }),
    () => createStringSelect("bad", []),
    () =>
      createStringSelect("bad", [{ label: "A", value: "a" }], {
        max_values: 2,
      }),
    () =>
      createStringSelect("bad", [
        { label: "A", value: "a" },
        { label: "B", value: "a" },
      ]),
    () => createUserSelect("bad", { min_values: 2, max_values: 1 }),
    () => createRoleSelect("bad", { max_values: 26 }),
    () => createChannelSelect("bad", { min_values: 0.5 }),
    () =>
      createMentionableSelect("bad", {
        max_values: 1,
        default_values: [
          { id: "1", type: "user" },
          { id: "2", type: "role" },
        ],
      }),
    () => createMediaGallery([]),
    () => createMediaGallery(Array(11).fill("https://example.com/image.png")),
    () =>
      createThumbnail("https://example.com/image.png", {
        description: "x".repeat(1025),
      }),
    () => createFile("https://example.com/file.pdf"),
    () => createFile("attachment://"),
    () => createSeparator({ id: -1 }),
  ])("rejects invalid factory input %#", (invalid) => {
    expect(invalid).toThrow(RangeError);
  });

  test("validates raw components, placement, and button modes", () => {
    const invalid = [
      [{ type: 2, custom_id: "top", style: 1, label: "Bad" }],
      [
        {
          type: 17,
          components: [
            { type: 17, components: [{ type: 10, content: "nested" }] },
          ],
        },
      ],
      [{ type: 1, components: [button(), createUserSelect("select")] }],
      [
        {
          type: 1,
          components: [createUserSelect("one"), createRoleSelect("two")],
        },
      ],
      [
        {
          type: 9,
          components: [{ type: 10, content: "text" }],
          accessory: createSeparator(),
        },
      ],
      [
        {
          type: 1,
          components: [
            {
              type: 2,
              style: 5,
              label: "Bad",
              url: "https://example.com",
              custom_id: "bad",
            },
          ],
        },
      ],
      [
        {
          type: 1,
          components: [{ type: 2, style: 6, sku_id: "123", label: "Bad" }],
        },
      ],
      [
        {
          type: 1,
          components: [
            {
              type: 2,
              style: 1,
              custom_id: "bad",
              label: "Bad",
              url: "https://example.com",
            },
          ],
        },
      ],
    ];
    for (const components of invalid)
      expect(() =>
        createComponentMessage(components as MessageComponent[]),
      ).toThrow();
  });

  test("enforces message-wide limits and unique IDs, including accessories", () => {
    const text = createTextDisplay("text");
    expect(
      createComponentMessage(Array(40).fill(text)).components,
    ).toHaveLength(40);
    expect(() => createComponentMessage(Array(41).fill(text))).toThrow("40");
    expect(
      createComponentMessage([createContainer(Array(39).fill(text))])
        .components,
    ).toHaveLength(1);
    expect(() =>
      createComponentMessage([createContainer(Array(39).fill(text)), text]),
    ).toThrow("40");
    expect(() =>
      createComponentMessage([
        createSection([text], button()),
        createActionRow([button()]),
      ]),
    ).toThrow("custom_ids");
    expect(() =>
      createComponentMessage([
        createTextDisplay("A", { id: 1 }),
        createSection(
          [text],
          createThumbnail("https://example.com/image.png", { id: 1 }),
        ),
      ]),
    ).toThrow("ids");
    expect(() =>
      createComponentMessage([
        createTextDisplay("A", { id: 0 }),
        createTextDisplay("B", { id: 0 }),
      ]),
    ).not.toThrow();
    expect(() => createComponentMessage([])).toThrow();
    const longText = createTextDisplay("x".repeat(2000));
    expect(() =>
      createComponentMessage([longText, createContainer([longText])]),
    ).not.toThrow();
    expect(() =>
      createComponentMessage([longText, createContainer([longText, text])]),
    ).toThrow("4000");
  });

  test.each(["content", "embeds", "poll", "stickers", "sticker_ids"])(
    "rejects incompatible v2 field %s",
    (key) => {
      expect(() =>
        createComponentMessage([createTextDisplay("text")], {
          [key]: [],
        } as ComponentMessageOptions),
      ).toThrow(key);
    },
  );
});

describe("Components v2 transport compatibility", () => {
  test("preserves v2 flags in replies, ephemeral replies, edits and follow-ups", async () => {
    const requests: { method: string; body: unknown }[] = [];
    const responses: unknown[] = [];
    const rest = createREST({
      fetch: async (request) => {
        requests.push({ method: request.method, body: await request.json() });
        return Response.json(originalMessage);
      },
    });
    const payload = createComponentMessage([createTextDisplay("Hello")]);
    const reply = new CommandInteractionContext(
      slash(),
      rest,
      async (response) => {
        responses.push(response);
      },
    );
    await reply.reply(payload);
    await reply.editReply(payload);
    await reply.followUp(payload);
    const ephemeral = new CommandInteractionContext(
      slash(),
      rest,
      async (response) => {
        responses.push(response);
      },
    );
    await ephemeral.replyEphemeral(payload);
    const deferred = new CommandInteractionContext(
      slash(),
      rest,
      async (response) => {
        responses.push(response);
      },
    );
    await deferred.defer(true);
    await deferred.replyEphemeral(payload);
    expect(responses).toEqual([
      { type: 4, data: payload },
      { type: 4, data: { ...payload, flags: 32768 | 64 } },
      { type: 5, data: { flags: 64 } },
    ]);
    expect(requests).toEqual([
      { method: "PATCH", body: payload },
      { method: "POST", body: payload },
      { method: "PATCH", body: payload },
    ]);
    expect(payload.flags).toBe(32768);
  });

  test("updates component messages and sends channel messages through typed REST", async () => {
    const payload = createComponentMessage([createActionRow([button()])]);
    const responses: unknown[] = [];
    const rest = createREST({
      fetch: async (request) => {
        expect(await request.json()).toEqual(payload);
        return Response.json(originalMessage);
      },
    });
    const ctx = new ComponentInteractionContext(
      {
        ...base,
        type: 3,
        data: { component_type: 2, custom_id: "confirm" },
        message: originalMessage,
      },
      rest,
      async (response) => {
        responses.push(response);
      },
    );
    await ctx.update(payload);
    expect(responses).toEqual([{ type: 7, data: payload }]);
    await rest.POST("/channels/{channel_id}/messages", {
      params: { path: { channel_id: base.channel_id } },
      body: payload,
    });
  });
});
