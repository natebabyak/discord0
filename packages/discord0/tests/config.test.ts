import { afterEach, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  devSyncScope,
  loadConfig,
  resolveSync,
  validateConfig,
} from "../bin/config";
import { defineConfig } from "../src/config";

const guild = "100000000000000789";

test("defineConfig returns the config it is given", () => {
  const adapter = {
    name: "fake",
    runtime: { module: "/fake/index.js", export: "fake" },
    platform: "node" as const,
    output: "index.mjs",
    start: ["node", "index.mjs"],
  };
  const config = { adapter, sync: { deploy: false as const } };
  expect(defineConfig(config)).toBe(config);
  expect(validateConfig(config)).toBe(config);
  for (const bad of ["cloudflare", { name: "x" }])
    expect(() => validateConfig({ adapter: bad })).toThrow(
      "adapter must be an adapter",
    );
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

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true });
});

/** A project whose config reads the guild from the environment. */
async function project(env: Record<string, string>) {
  const cwd = await mkdtemp(join(tmpdir(), "discord0-config-"));
  roots.push(cwd);
  await writeFile(
    join(cwd, "discord0.config.ts"),
    "export default { guild: process.env.DISCORD0_TEST_GUILD, sync: { deploy: 'guild' } };",
  );
  for (const [name, contents] of Object.entries(env))
    await writeFile(join(cwd, name), contents);
  return cwd;
}

test("the config reads .env and .env.local, then forgets them", async () => {
  const local = await project({
    ".env": "DISCORD0_TEST_GUILD=100000000000000111\n",
    ".env.local": "DISCORD0_TEST_GUILD=100000000000000222\n",
  });
  expect(await loadConfig(local)).toMatchObject({
    guild: "100000000000000222",
  });
  // Values from env files never outlive the load, so deploy's provider CLI can't see them.
  expect(process.env.DISCORD0_TEST_GUILD).toBeUndefined();
});

test("real environment variables win over env files", async () => {
  const cwd = await project({
    ".env": "DISCORD0_TEST_GUILD=100000000000000111\n",
  });
  process.env.DISCORD0_TEST_GUILD = "100000000000000333";
  try {
    expect(await loadConfig(cwd)).toMatchObject({
      guild: "100000000000000333",
    });
  } finally {
    delete process.env.DISCORD0_TEST_GUILD;
  }
});

test("an empty or unset guild is no guild", async () => {
  expect(validateConfig({ guild: "" })).toEqual({});
  expect(validateConfig({ guild: undefined })).toEqual({});
  // sync.deploy "guild" then needs a value.
  const cwd = await project({ ".env": "DISCORD0_TEST_GUILD=\n" });
  await expect(loadConfig(cwd)).rejects.toThrow('sync.deploy is "guild"');
});
