import { expect, test } from "bun:test";

import { devSyncScope, resolveSync, validateConfig } from "../bin/config";
import { defineConfig } from "../src/config";

const guild = "100000000000000789";

test("defineConfig returns the config it is given", () => {
  const config = { adapter: "vercel", sync: { deploy: false as const } };
  expect(defineConfig(config)).toBe(config);
  expect(validateConfig(config)).toBe(config);
});

test("dev syncs to the config guild unless turned off", () => {
  expect(devSyncScope({})).toBe(false);
  expect(devSyncScope({ guild })).toBe("guild");
  expect(devSyncScope({ guild, sync: { dev: false } })).toBe(false);
  expect(resolveSync({}, devSyncScope({ guild }), { guild })).toEqual({
    guild,
  });
  expect(resolveSync({ sync: false }, "guild", { guild })).toBe(false);
  // An explicit --guild still syncs when the config turns dev sync off.
  expect(resolveSync({ guild: "100000000000000456" }, false, {})).toEqual({
    guild: "100000000000000456",
  });
});

test("flags override the configured scope", () => {
  expect(resolveSync({}, "global", { guild })).toEqual({ guild: undefined });
  expect(resolveSync({ scope: "guild" }, "global", { guild })).toEqual({
    guild,
  });
  expect(resolveSync({ scope: "global" }, "guild", { guild })).toEqual({
    guild: undefined,
  });
  expect(resolveSync({}, false, { guild })).toBe(false);
  expect(() => resolveSync({ scope: "guild" }, "global", {})).toThrow(
    "Guild sync needs --guild",
  );
  expect(() => resolveSync({ scope: "global", guild }, "global", {})).toThrow(
    "--guild syncs to one server",
  );
});
