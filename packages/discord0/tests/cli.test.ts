import { afterEach, describe, expect, test } from "bun:test";
import {
  cp,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { syncProject } from "../bin/sync";
import { packageManager } from "../src/package-manager";

const packageDirectory = fileURLToPath(new URL("../", import.meta.url));
const packagesDirectory = resolve(packageDirectory, "..");
const entrypoint = join(packageDirectory, "bin", "cli.ts");
const templateDirectory = join(packageDirectory, "template");
const bunTypeRoots = dirname(
  dirname(fileURLToPath(import.meta.resolve("@types/bun/package.json"))),
);
const temporaryDirectories: string[] = [];

async function temporaryDirectory(root = tmpdir()) {
  const directory = await mkdtemp(join(root, "discord0-cli-"));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(async () => {
  for (const directory of temporaryDirectories.splice(0)) {
    // Only recursively remove the exact temporary root owned by this test.
    const absolute = resolve(directory);
    if (
      ![resolve(tmpdir()), resolve(packageDirectory)].includes(
        dirname(absolute),
      ) ||
      !basename(absolute).startsWith("discord0-cli-")
    )
      throw new Error(`Unexpected cleanup target: ${absolute}`);
    await rm(absolute, { recursive: true, force: true });
  }
});

function run(cwd: string, args: string[], script = entrypoint) {
  return Bun.spawnSync([process.execPath, script, ...args], {
    cwd,
    stdout: "pipe",
    stderr: "pipe",
  });
}

async function templateFiles(
  directory: string,
  prefix = "",
): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const name = join(prefix, entry.name);
    if (entry.isDirectory())
      files.push(...(await templateFiles(join(directory, entry.name), name)));
    else files.push(name);
  }
  return files;
}

describe("discord0 init", () => {
  test("copies the whole template and links the chosen adapter", async () => {
    const cwd = await temporaryDirectory();
    const result = run(cwd, ["init", "my-app"]);
    expect(result.exitCode, result.stderr.toString()).toBe(0);
    expect(result.stdout.toString()).toContain(`${packageManager()} install`);
    expect(result.stdout.toString()).toContain("DISCORD_GUILD_ID");
    expect(result.stdout.toString()).toContain("--tunnel");
    const destination = join(cwd, "my-app");
    for (const source of await templateFiles(templateDirectory)) {
      if (source === "package.json") continue;
      if (source === "discord0.config.ts") continue;
      const target = source.startsWith("_") ? `.${source.slice(1)}` : source;
      expect(await readFile(join(destination, target))).toEqual(
        await readFile(join(templateDirectory, source)),
      );
    }
    for (const stored of ["_gitignore", "_yarnrc.yml"])
      expect(await Bun.file(join(destination, stored)).exists()).toBe(false);
    const manifest = await Bun.file(join(destination, "package.json")).json();
    expect(manifest.name).toBe("my-app");
    expect(manifest.scripts.dev).toBe("discord0 dev");
    expect(manifest.scripts.deploy).toBe("discord0 deploy");
    expect(manifest.scripts.sync).toBe("discord0 sync");
    expect(
      await readFile(join(destination, "discord0.config.ts"), "utf8"),
    ).toContain('import adapter from "@discord0/adapter-cloudflare";');
    expect(resolve(destination, manifest.dependencies.discord0.slice(5))).toBe(
      resolve(packageDirectory),
    );
    expect(
      resolve(
        destination,
        manifest.devDependencies["@discord0/adapter-cloudflare"].slice(5),
      ),
    ).toBe(join(packagesDirectory, "adapter-cloudflare"));
    expect(await readdir(cwd)).toEqual(["my-app"]);

    const vercel = run(cwd, ["init", "other", "--adapter", "vercel"]);
    expect(vercel.exitCode, vercel.stderr.toString()).toBe(0);
    const other = await Bun.file(join(cwd, "other", "package.json")).json();
    expect(
      await readFile(join(cwd, "other", "discord0.config.ts"), "utf8"),
    ).toContain('import adapter from "@discord0/adapter-vercel";');
    expect(Object.keys(other.devDependencies)).toContain(
      "@discord0/adapter-vercel",
    );
    expect(Object.keys(other.devDependencies)).not.toContain(
      "@discord0/adapter-cloudflare",
    );
  });

  test("creates nested paths with package-safe names", async () => {
    const cwd = await temporaryDirectory();
    const result = run(cwd, ["init", join("nested", "My Bot")]);
    expect(result.exitCode, result.stderr.toString()).toBe(0);
    expect(
      (await Bun.file(join(cwd, "nested", "My Bot", "package.json")).json())
        .name,
    ).toBe("my-bot");
    expect(run(cwd, ["init", "discord0"]).exitCode).toBe(0);
    expect(
      (await Bun.file(join(cwd, "discord0", "package.json")).json()).name,
    ).toBe("discord0-app");
  });

  test("without a directory, initializes the empty current directory once", async () => {
    const cwd = await temporaryDirectory();
    const result = run(cwd, ["init"]);
    expect(result.exitCode, result.stderr.toString()).toBe(0);
    expect(await Bun.file(join(cwd, "src", "index.ts")).exists()).toBe(true);
    expect(run(cwd, ["init"]).stderr.toString()).toContain("not empty");
  });

  test("refuses non-empty directories and files without changing them", async () => {
    const cwd = await temporaryDirectory();
    const destination = join(cwd, "existing");
    await mkdir(destination);
    await writeFile(join(destination, "keep.txt"), "keep this file");
    const existing = run(cwd, ["init", "existing"]);
    expect(existing.exitCode).toBe(1);
    expect(existing.stderr.toString()).toContain("not empty");
    expect(await readdir(destination)).toEqual(["keep.txt"]);
    const file = run(cwd, ["init", join("existing", "keep.txt")]);
    expect(file.exitCode).toBe(1);
    expect(file.stderr.toString()).toContain("not a regular directory");
    expect(await readFile(join(destination, "keep.txt"), "utf8")).toBe(
      "keep this file",
    );
  });

  test("help and invalid arguments create nothing", async () => {
    const cwd = await temporaryDirectory();
    for (const args of [["--help"], ["init", "-h"], ["dev", "--help"]]) {
      const result = run(cwd, args);
      expect(result.exitCode).toBe(0);
      expect(result.stdout.toString()).toContain("Usage:");
      if (args[0] === "dev" || args[0] === "--help")
        expect(result.stdout.toString()).toContain("--tunnel");
    }
    for (const args of [
      [],
      ["create", "app"],
      ["init", "one", "two"],
      ["init", "--force"],
      ["init", "app", "--adapter", "heroku"],
      ["dev", "--guild", "123"],
      ["dev", "a.ts", "b.ts"],
    ]) {
      const result = run(cwd, args);
      expect(result.exitCode).toBe(1);
      expect(result.stderr.toString()).toContain("Usage:");
    }
    expect(await readdir(cwd)).toEqual([]);
  });

  test("cannot copy the template into itself", async () => {
    const cwd = await temporaryDirectory();
    const copy = join(cwd, "package");
    for (const directory of ["bin", "src"])
      await cp(join(packageDirectory, directory), join(copy, directory), {
        recursive: true,
      });
    await cp(
      join(packageDirectory, "package.json"),
      join(copy, "package.json"),
    );
    await cp(templateDirectory, join(copy, "template"), { recursive: true });
    const target = join(copy, "template", "nested");
    const result = run(
      cwd,
      ["init", join("package", "template", "nested")],
      join(copy, "bin", "cli.ts"),
    );
    expect(result.exitCode).toBe(1);
    expect(result.stderr.toString()).toContain("outside the template");
    await expect(lstat(target)).rejects.toMatchObject({ code: "ENOENT" });
  });

  test("the package tarball contains a working binary and template", async () => {
    const cwd = await temporaryDirectory();
    const archive = join(cwd, "discord0.tgz");
    const packed = Bun.spawnSync(
      [
        process.execPath,
        "pm",
        "pack",
        "--filename",
        archive,
        "--ignore-scripts",
        "--quiet",
      ],
      { cwd: packageDirectory, stdout: "pipe", stderr: "pipe" },
    );
    expect(packed.exitCode, packed.stderr.toString()).toBe(0);
    const extracted = Bun.spawnSync(["tar", "-xf", archive, "-C", cwd]);
    expect(extracted.exitCode).toBe(0);
    const bin = join(cwd, "package", "bin", "discord0.js");
    const result = run(cwd, ["init", "app"], bin);
    expect(result.exitCode, result.stderr.toString()).toBe(0);
    expect(await Bun.file(join(cwd, "app", ".gitignore")).exists()).toBe(true);
    const help = run(cwd, ["deploy", "--help"], bin);
    expect(help.exitCode, help.stderr.toString()).toBe(0);
    expect(help.stdout.toString()).toContain("--no-sync");
  });

  test("the generated source type-checks and serves signed interactions", async () => {
    const cwd = await temporaryDirectory();
    expect(run(cwd, ["init", "app"]).exitCode).toBe(0);
    const project = join(cwd, "app");
    const config = join(cwd, "check-template.json");
    // Resolve local sources only for this check; the project stays unchanged.
    await writeFile(
      config,
      JSON.stringify({
        extends: join(project, "tsconfig.json"),
        compilerOptions: {
          paths: {
            discord0: [join(packageDirectory, "src", "index.ts")],
            "discord0/testing": [
              join(packageDirectory, "src", "testing", "index.ts"),
            ],
          },
          typeRoots: [bunTypeRoots],
        },
        include: [join(project, "src")],
      }),
    );
    const check = Bun.spawnSync([process.execPath, "check", "-p", config], {
      cwd: project,
      stdout: "pipe",
      stderr: "pipe",
    });
    expect(
      check.exitCode,
      check.stdout.toString() + check.stderr.toString(),
    ).toBe(0);
    await writeFile(
      join(project, "verify.ts"),
      `
      import assert from "node:assert/strict";
      import app from "./src/index";
      globalThis.fetch = async () => { throw new Error("Unexpected network request"); };
      const keys = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]);
      process.env.DISCORD_PUBLIC_KEY = Buffer.from(await crypto.subtle.exportKey("raw", keys.publicKey)).toString("hex");
      const completions = [];
      for (const [payload, expected] of [
        [{ type: 1 }, { type: 1 }],
        [{ type: 2, id: "1", application_id: "2", token: "test", version: 1,
          data: { name: "ping", type: 1 } }, { type: 4, data: { content: "Pong!" } }],
      ]) {
        const body = JSON.stringify(payload);
        const timestamp = Math.floor(Date.now() / 1000).toString();
        const signature = Buffer.from(await crypto.subtle.sign("Ed25519", keys.privateKey,
          new TextEncoder().encode(timestamp + body))).toString("hex");
        const response = await app.fetch(new Request("https://example.com/interactions", {
          method: "POST", body, headers: {
            "x-signature-ed25519": signature, "x-signature-timestamp": timestamp,
          },
        }), { waitUntil: (promise) => completions.push(promise) });
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), expected);
      }
      assert.equal(completions.length, 2);
      await Promise.all(completions);
      assert.deepEqual(app.commands.map((command) => command.name), ["ping"]);
      console.log("Signed interactions passed");
    `,
    );
    const smoke = Bun.spawnSync(
      [process.execPath, "run", "--tsconfig-override", config, "verify.ts"],
      { cwd: project, stdout: "pipe", stderr: "pipe" },
    );
    expect(
      smoke.exitCode,
      smoke.stdout.toString() + smoke.stderr.toString(),
    ).toBe(0);
    expect(smoke.stdout.toString()).toContain("Signed interactions passed");
  });
});

/** An app whose REST client asserts the sync request instead of calling Discord. */
const syncingApp = (guildId: string | undefined, log = "") => `
  import assert from "node:assert/strict";
  ${log}
  export default {
    fetch(request, execution) {
      execution.waitUntil(Promise.resolve());
      return new Response("ok:" + process.env.DISCORD_PUBLIC_KEY);
    },
    commands: [{ name: "ping", description: "Ping" }],
    [Symbol.for("discord0.rest")]: { async PUT(path, options) {
      assert.equal(path, ${JSON.stringify(
        guildId
          ? "/applications/{application_id}/guilds/{guild_id}/commands"
          : "/applications/{application_id}/commands",
      )});
      assert.deepEqual(options.params.path, ${JSON.stringify({ application_id: "123", ...(guildId ? { guild_id: guildId } : {}) })});
      return { data: options.body };
    } },
  };
`;

describe("command sync", () => {
  test.each([undefined, "100000000000000456"])(
    "deploy syncs with the project's .env (guild %p)",
    async (guildId) => {
      const cwd = await temporaryDirectory();
      await mkdir(join(cwd, "src"));
      await writeFile(join(cwd, "src", "index.ts"), syncingApp(guildId));
      await writeFile(join(cwd, ".env"), "APPLICATION_ID=123\n");
      expect(await syncProject("src/index.ts", cwd, guildId)).toBe(0);
    },
  );

  test("discord0 sync chooses its scope from flags and the config guild", async () => {
    const cwd = await temporaryDirectory();
    await mkdir(join(cwd, "src"));
    await writeFile(join(cwd, ".env"), "APPLICATION_ID=123\n");
    const guildId = "100000000000000456";
    await writeFile(join(cwd, "src", "global.ts"), syncingApp(undefined));
    await writeFile(join(cwd, "src", "guild.ts"), syncingApp(guildId));
    const sync = (args: string[]) => run(cwd, ["sync", ...args]);
    expect(sync(["src/global.ts"]).exitCode).toBe(0);
    expect(sync(["src/global.ts", "--scope", "global"]).exitCode).toBe(0);
    expect(sync(["src/guild.ts", "--guild", guildId]).exitCode).toBe(0);
    const missing = sync(["src/guild.ts", "--scope", "guild"]);
    expect(missing.exitCode).toBe(1);
    expect(missing.stderr.toString()).toContain("Guild sync needs --guild");
    await writeFile(
      join(cwd, "discord0.config.ts"),
      `export default { entry: "src/guild.ts", guild: "${guildId}" };`,
    );
    const configured = sync(["--scope", "guild"]);
    expect(configured.exitCode, configured.stderr.toString()).toBe(0);
    expect(configured.stdout.toString()).toContain(`guild ${guildId}`);
    for (const args of [
      ["--scope", "everywhere"],
      ["--scope", "global", "--guild", guildId],
      ["--guild", "123"],
      ["a.ts", "b.ts"],
    ]) {
      const result = sync(args);
      expect(result.exitCode).toBe(1);
      expect(result.stderr.toString()).toContain("Usage: discord0 sync");
    }
    expect(sync(["--help"]).stdout.toString()).toContain("--scope");
  });

  test("invalid configs fail with the option at fault", async () => {
    const cwd = await temporaryDirectory();
    for (const [config, problem] of [
      ["{ adapter: 'Bad Name' }", "adapter must be"],
      ["{ guild: '123' }", "guild must be"],
      ["{ sync: { dev: 'global' } }", "sync.dev must be"],
      ["{ sync: { deploy: 'guild' } }", 'sync.deploy is "guild"'],
      ["{ extra: true }", 'unknown option "extra"'],
      ["[]", "export default defineConfig"],
    ]) {
      await writeFile(
        join(cwd, "discord0.config.ts"),
        `export default ${config};`,
      );
      const result = run(cwd, ["sync"]);
      expect(result.exitCode).toBe(1);
      expect(result.stderr.toString()).toContain(
        `discord0.config.ts: ${problem}`,
      );
      expect(result.stderr.toString()).not.toContain("Usage:");
    }
  });

  test("sync fails for entry points without a default app", async () => {
    const cwd = await temporaryDirectory();
    await writeFile(join(cwd, "index.ts"), "export const app = {};");
    expect(await syncProject("index.ts", cwd, undefined)).not.toBe(0);
  });
});

describe("discord0 dev", () => {
  test("hot-reloads a project inside the checkout and syncs to the config guild", async () => {
    const cwd = await temporaryDirectory(packageDirectory);
    const entry = join(cwd, "index.ts");
    const guildId = "100000000000000456";
    const source = (message: string) =>
      syncingApp(guildId, `setTimeout(() => process.exit(0), 1500);`).replace(
        `"ok:"`,
        JSON.stringify(message),
      );
    await writeFile(entry, source("before:"));
    await writeFile(join(cwd, ".env"), "APPLICATION_ID=123\n");
    await writeFile(
      join(cwd, "discord0.config.ts"),
      `export default { entry: "index.ts", guild: "${guildId}" };`,
    );
    const child = Bun.spawn([process.execPath, entrypoint, "dev"], {
      cwd,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, DISCORD_PUBLIC_KEY: "test-key", PORT: "0" },
    });
    const errors = new Response(child.stderr).text();
    let output = "";
    const reader = child.stdout.getReader();
    const read = async (pattern: RegExp) => {
      const deadline = Date.now() + 3000;
      while (!pattern.test(output) && Date.now() < deadline) {
        const chunk = await reader.read();
        if (chunk.done) break;
        output += new TextDecoder().decode(chunk.value);
      }
      return output.match(pattern)?.[0];
    };
    try {
      const url = await read(/http:\/\/127\.0\.0\.1:\d+\/interactions/);
      expect(url, output || (await errors)).toBeDefined();
      expect(await read(/dev --tunnel/)).toBeDefined();
      expect(await read(/Synced 1 commands \(guild \d+\)/)).toBeDefined();
      expect(await (await fetch(url!)).text()).toBe("before:test-key");
      await writeFile(entry, source("after:"));
      let body = "";
      const deadline = Date.now() + 3000;
      while (Date.now() < deadline) {
        body = await (await fetch(url!)).text();
        if (body === "after:test-key") break;
        await Bun.sleep(25);
      }
      expect(body).toBe("after:test-key");
      reader.releaseLock();
    } finally {
      await child.exited;
    }
    // Unchanged commands are not synced again after the reload.
    expect(output.match(/Synced/g)).toHaveLength(1);
    expect(await errors).not.toContain("will not be watched");
    expect(child.exitCode).toBe(0);
  });
});
