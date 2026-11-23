import { expect, test } from "bun:test";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import {
  outputs,
  renderPackageFile,
  renderSitePage,
} from "../scripts/errors-docs";
import {
  Discord,
  Discord0Error,
  errorCatalog,
  InteractionAlreadyRepliedError,
  ValidationError,
} from "../src";
import { describeInteraction } from "../src/errors";
import { DiscordAPIError } from "../src/rest/discord-api-error";

const packages = join(import.meta.dir, "../..");

async function sources(): Promise<string> {
  const files: string[] = [];
  for (const directory of await readdir(packages)) {
    for (const root of ["src", "bin"]) {
      const base = join(packages, directory, root);
      const entries = await readdir(base, { recursive: true }).catch(() => []);
      for (const entry of entries)
        if (entry.endsWith(".ts") && !entry.includes("generated"))
          files.push(await readFile(join(base, entry), "utf8"));
    }
  }
  return files.join("\n");
}

test("the generated error reference is up to date (run bun run errors:docs)", async () => {
  expect(await readFile(outputs.package, "utf8")).toBe(renderPackageFile());
  expect(await readFile(outputs.site, "utf8")).toBe(renderSitePage());
});

test("every catalog code is used, and every code in use is cataloged", async () => {
  const code = await sources();
  const catalog = code.slice(
    code.indexOf("export const errorCatalog"),
    code.indexOf("} as const satisfies Record<string, ErrorInfo>"),
  );
  const rest = code.replace(catalog, "");
  for (const name of Object.keys(errorCatalog))
    expect({ name, used: rest.includes(`"${name}"`) }).toEqual({
      name,
      used: true,
    });
  // Bracketed codes written by hand, as in the generated deploy wrapper.
  for (const [, name] of rest.matchAll(/\[([A-Z][A-Z_]+)\] /g))
    expect(Object.keys(errorCatalog)).toContain(name!);
});

test("catalog entries say why and how to fix, in full sentences", () => {
  for (const [code, info] of Object.entries(errorCatalog)) {
    expect(code).toMatch(/^[A-Z][A-Z_]+$/);
    for (const text of [info.summary, info.why, info.fix])
      expect({ code, text, ends: /[.)`]$/.test(text) }).toMatchObject({
        ends: true,
      });
  }
});

test("errors lead with the code, then say what, why, fix, and where to read more", () => {
  let error: unknown;
  try {
    new Discord()
      .command("ban", "Ban a member", () => "ok")
      .command("ban", "Ban again", () => "ok");
  } catch (caught) {
    error = caught;
  }
  expect(error).toBeInstanceOf(Discord0Error);
  const thrown = error as Discord0Error;
  expect(thrown.code).toBe("DUPLICATE_COMMAND");
  expect(thrown.detail).toBe("Duplicate command: ban");
  expect(thrown.message.split("\n")).toEqual([
    "[DUPLICATE_COMMAND] Duplicate command: ban",
    `  Why: ${errorCatalog.DUPLICATE_COMMAND.why}`,
    `  Fix: ${errorCatalog.DUPLICATE_COMMAND.fix}`,
    "  Docs: https://github.com/natebabyak/discord0/blob/main/packages/discord0/ERRORS.md#duplicate_command",
  ]);
  expect(JSON.parse(JSON.stringify(thrown))).toMatchObject({
    code: "DUPLICATE_COMMAND",
    detail: "Duplicate command: ban",
  });
});

test("a specific fix replaces the general one, and context prefixes the detail", () => {
  const error = new Discord0Error("UNKNOWN_TASK", "Unknown task: x", {
    fix: "Use one of the app's tasks: a, b.",
  });
  expect(error.message).toContain("Fix: Use one of the app's tasks: a, b.");
  error.addContext('route("ops")');
  error.addContext('route("ops")');
  expect(error.message).toStartWith(
    '[UNKNOWN_TASK] route("ops"): Unknown task: x\n',
  );
});

test("errors raised inside route() name the mount", () => {
  expect(() => new Discord().route("ops", "Ops", new Discord())).toThrow(
    '[EMPTY_COMMAND_GROUP] route("ops"): /ops needs at least one subcommand',
  );
});

test("invalid names come with a valid one to use", () => {
  expect(() => new Discord().command("Open Ticket", "x", () => "")).toThrow(
    'Fix: Rename it, for example to "open-ticket".',
  );
  expect(() => new Discord().command("Привет", "x", () => "")).toThrow(
    'for example to "привет"',
  );
  expect(() => new Discord().task("Café Daily", "0 9 * * *", () => {})).toThrow(
    'for example to "cafe-daily"',
  );
});

test("specialized errors keep their classes and carry codes", () => {
  expect(new ValidationError([{ message: "Missing option: a" }])).toMatchObject(
    { code: "INVALID_COMMAND_OPTIONS", name: "ValidationError" },
  );
  const replied = new InteractionAlreadyRepliedError();
  expect(replied).toBeInstanceOf(Discord0Error);
  expect(replied.code).toBe("ALREADY_ACKNOWLEDGED");
});

test("Discord API errors list field errors, the route, and a hint, with tokens redacted", () => {
  const error = new DiscordAPIError(
    new Response(null, { status: 400 }),
    {
      code: 50035,
      message: "Invalid Form Body",
      errors: {
        content: {
          _errors: [{ code: "BASE_TYPE_MAX_LENGTH", message: "Too long." }],
        },
        embeds: { 0: { title: { _errors: [{ message: "Required." }] } } },
      },
    },
    new Request(
      "https://discord.com/api/v10/webhooks/123/secret-token/messages/@original",
      { method: "PATCH" },
    ),
  );
  expect(error.message).not.toContain("secret-token");
  expect(error.message.split("\n").slice(0, 3)).toEqual([
    "[DISCORD_API_ERROR] Invalid Form Body (HTTP 400, code 50035, PATCH /webhooks/123/:token/messages/@original)",
    "  - content: Too long.",
    "  - embeds.0.title: Required.",
  ]);
  expect(error.hint).toContain("Discord rejected fields");
  expect(
    new DiscordAPIError(new Response(null, { status: 401 }), {}).hint,
  ).toContain("Reset the bot token");
});

test("interactions are described by what the user did", () => {
  expect(
    describeInteraction({
      type: 2,
      data: {
        name: "ticket",
        options: [{ name: "open", type: 1, options: [] }],
      },
    }),
  ).toBe("/ticket open");
  expect(describeInteraction({ type: 4, data: { name: "find" } })).toBe(
    "autocomplete on /find",
  );
  expect(describeInteraction({ type: 3, data: { custom_id: "a:1" } })).toBe(
    'component "a:1"',
  );
  expect(describeInteraction({ type: 5, data: { custom_id: "m" } })).toBe(
    'modal "m"',
  );
});
