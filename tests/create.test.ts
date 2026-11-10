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

const packageDirectory = fileURLToPath(new URL("../", import.meta.url));
const packageJSON = await Bun.file(
  join(packageDirectory, "package.json"),
).json();
const entrypoint = resolve(packageDirectory, packageJSON.bin.discord0);
const templateDirectory = join(packageDirectory, "template");
const bunTypeRoots = dirname(
  dirname(fileURLToPath(import.meta.resolve("@types/bun/package.json"))),
);
const runtime = Bun.which("node") ?? process.execPath;
const temporaryDirectories: string[] = [];

async function temporaryDirectory(root = tmpdir()) {
  const directory = await mkdtemp(join(root, "discord0-create-"));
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
      !basename(absolute).startsWith("discord0-create-")
    )
      throw new Error(`Unexpected cleanup target: ${absolute}`);
    await rm(absolute, { recursive: true, force: true });
  }
});

function run(
  cwd: string,
  args: string[],
  script = entrypoint,
  executable = runtime,
) {
  return Bun.spawnSync([executable, script, ...args], {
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

describe("project scaffolding", () => {
  test("the package binary copies the whole local template from another cwd", async () => {
    const cwd = await temporaryDirectory();
    const result = run(cwd, ["my-app"]);
    expect(result.exitCode, result.stderr.toString()).toBe(0);
    expect(result.stdout.toString()).toContain("bun install");
    expect(result.stdout.toString()).toContain("bun dev");
    const destination = join(cwd, "my-app");
    for (const source of await templateFiles(templateDirectory)) {
      if (source === "package.json") continue;
      const target = source === "_gitignore" ? ".gitignore" : source;
      expect(await readFile(join(destination, target))).toEqual(
        await readFile(join(templateDirectory, source)),
      );
    }
    expect(await Bun.file(join(destination, "_gitignore")).exists()).toBe(
      false,
    );
    const manifest = await Bun.file(join(destination, "package.json")).json();
    expect(manifest.name).toBe("my-app");
    expect(manifest.scripts.dev).toBe("discord0 dev src/index.ts");
    expect(manifest.scripts.sync).toBe("discord0 sync src/index.ts");
    expect((await readdir(join(destination, "src"))).sort()).toEqual([
      "commands",
      "index.ts",
    ]);
    expect(manifest.dependencies.discord0).toStartWith("file:");
    expect(resolve(destination, manifest.dependencies.discord0.slice(5))).toBe(
      resolve(packageDirectory),
    );
    expect(
      (await Bun.file(join(templateDirectory, "package.json")).json()).name,
    ).toBe("discord0-app");
    expect(await readdir(cwd)).toEqual(["my-app"]);
  });

  test("supports the create subcommand, nested paths, and package-safe names", async () => {
    const cwd = await temporaryDirectory();
    const result = run(cwd, ["create", join("nested", "My Bot")]);
    expect(result.exitCode, result.stderr.toString()).toBe(0);
    const manifest = await Bun.file(
      join(cwd, "nested", "My Bot", "package.json"),
    ).json();
    expect(manifest.name).toBe("my-bot");
    expect(
      await Bun.file(join(cwd, "nested", "My Bot", ".env.example")).exists(),
    ).toBe(true);
    const sameName = run(cwd, ["discord0"]);
    expect(sameName.exitCode, sameName.stderr.toString()).toBe(0);
    expect(
      (await Bun.file(join(cwd, "discord0", "package.json")).json()).name,
    ).toBe("discord0-app");
  });

  test("can initialize an empty current directory with Bun as well as Node", async () => {
    const cwd = await temporaryDirectory();
    const result = run(cwd, ["."], entrypoint, process.execPath);
    expect(result.exitCode, result.stderr.toString()).toBe(0);
    expect(
      await Bun.file(join(cwd, "src", "commands", "ping.ts")).exists(),
    ).toBe(true);
    expect((await Bun.file(join(cwd, "package.json")).json()).name).toMatch(
      /^[a-z0-9-]+$/,
    );
  });

  test("refuses non-empty directories and files without changing their contents", async () => {
    const cwd = await temporaryDirectory();
    const destination = join(cwd, "existing");
    await mkdir(destination);
    await writeFile(join(destination, "keep.txt"), "keep this file");
    const existing = run(cwd, ["existing"]);
    expect(existing.exitCode).toBe(1);
    expect(existing.stderr.toString()).toContain("not empty");
    expect(await readdir(destination)).toEqual(["keep.txt"]);
    expect(await readFile(join(destination, "keep.txt"), "utf8")).toBe(
      "keep this file",
    );
    const file = run(cwd, [join("existing", "keep.txt")]);
    expect(file.exitCode).toBe(1);
    expect(file.stderr.toString()).toContain("not a regular directory");
    expect(await readFile(join(destination, "keep.txt"), "utf8")).toBe(
      "keep this file",
    );
  });

  test("help and invalid arguments do not create files", async () => {
    const cwd = await temporaryDirectory();
    for (const args of [["--help"], ["create", "-h"]]) {
      const result = run(cwd, args);
      expect(result.exitCode).toBe(0);
      expect(result.stdout.toString()).toContain("Usage:");
    }
    for (const args of [[], [""], ["--force"], ["one", "two"]]) {
      const result = run(cwd, args);
      expect(result.exitCode).toBe(1);
      expect(result.stderr.toString()).toContain("Usage:");
    }
    expect(await readdir(cwd)).toEqual([]);
  });

  test("create without a directory initializes the current directory", async () => {
    const cwd = await temporaryDirectory();
    const result = run(cwd, ["create"], entrypoint, process.execPath);
    expect(result.exitCode, result.stderr.toString()).toBe(0);
    expect(await Bun.file(join(cwd, "src", "index.ts")).exists()).toBe(true);
    expect(run(cwd, ["create"]).stderr.toString()).toContain("not empty");
  });

  test("the package tarball contains a working binary and serverless template", async () => {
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
    const extracted = Bun.spawnSync(["tar", "-xf", archive, "-C", cwd], {
      stdout: "pipe",
      stderr: "pipe",
    });
    expect(extracted.exitCode, extracted.stderr.toString()).toBe(0);
    const manifest = await Bun.file(
      join(cwd, "package", "package.json"),
    ).json();
    expect(manifest.private).toBe(true);
    const result = run(
      cwd,
      ["create", "app"],
      resolve(cwd, "package", manifest.bin.discord0),
    );
    expect(result.exitCode, result.stderr.toString()).toBe(0);
    expect(await Bun.file(join(cwd, "app", ".env.example")).exists()).toBe(
      true,
    );
    expect(await Bun.file(join(cwd, "app", ".gitignore")).exists()).toBe(true);
    expect(
      (await Bun.file(join(cwd, "app", "package.json")).json()).dependencies
        .discord0,
    ).toBe("file:../package");
    const deployHelp = run(
      cwd,
      ["deploy", "--help"],
      resolve(cwd, "package", manifest.bin.discord0),
    );
    expect(deployHelp.exitCode, deployHelp.stderr.toString()).toBe(0);
    expect(deployHelp.stdout.toString()).toContain("cloudflare|vercel|netlify");
    for (const provider of ["cloudflare", "vercel", "netlify"])
      expect(
        await Bun.file(
          join(cwd, "package", "src", "adapters", `${provider}.ts`),
        ).exists(),
      ).toBe(true);
  });

  test("cannot copy the template into itself", async () => {
    const cwd = await temporaryDirectory();
    const copy = join(cwd, "package");
    const copiedEntrypoint = resolve(copy, packageJSON.bin.discord0);
    await mkdir(dirname(copiedEntrypoint), { recursive: true });
    await cp(entrypoint, copiedEntrypoint);
    await cp(
      join(packageDirectory, "package.json"),
      join(copy, "package.json"),
    );
    await cp(templateDirectory, join(copy, "template"), { recursive: true });
    const target = join(copy, "template", "nested");
    const result = run(
      cwd,
      [join("package", "template", "nested")],
      copiedEntrypoint,
    );
    expect(result.exitCode).toBe(1);
    expect(result.stderr.toString()).toContain("outside the template");
    await expect(lstat(target)).rejects.toMatchObject({ code: "ENOENT" });
  });

  test("the generated source type-checks and serves signed interactions without installing", async () => {
    const cwd = await temporaryDirectory();
    const result = run(cwd, ["app"]);
    expect(result.exitCode, result.stderr.toString()).toBe(0);
    const project = join(cwd, "app");
    const config = join(cwd, "check-template.json");
    // Resolve existing local dependencies only for this verification; the copied
    // project's own tsconfig and install instructions remain unchanged.
    await writeFile(
      config,
      JSON.stringify({
        extends: join(project, "tsconfig.json"),
        compilerOptions: {
          paths: {
            discord0: [join(packageDirectory, "src", "index.ts")],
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
      import { app } from "./src/index";
      const localFetch = globalThis.fetch;
      globalThis.fetch = async () => { throw new Error("Unexpected network request"); };
      const keys = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]);
      const publicKey = Buffer.from(await crypto.subtle.exportKey("raw", keys.publicKey)).toString("hex");
      process.env.DISCORD_PUBLIC_KEY = publicKey;
      process.env.PORT = "0";
      const { serve } = await import(${JSON.stringify(join(packageDirectory, "bin", "run.ts").replaceAll("\\", "/"))});
      const server = serve(app);
      const completions = [];
      const execution = { waitUntil(promise) { completions.push(promise); } };
      try {
      for (const [payload, expected] of [
        [{ type: 1 }, { type: 1 }],
        [{ type: 2, id: "1", application_id: "2", token: "test", version: 1,
          data: { name: "ping", type: 1 } }, { type: 4, data: { content: "Pong!" } }],
      ]) {
        const body = JSON.stringify(payload);
        const timestamp = Math.floor(Date.now() / 1000).toString();
        const signature = Buffer.from(await crypto.subtle.sign("Ed25519", keys.privateKey,
          new TextEncoder().encode(timestamp + body))).toString("hex");
        const request = new Request("https://example.com/interactions", {
          method: "POST", body, headers: {
            "x-signature-ed25519": signature, "x-signature-timestamp": timestamp,
          },
        });
        const localRequest = new Request(new URL("/interactions", server.url), request.clone());
        const localResponse = await localFetch(localRequest);
        assert.equal(localResponse.status, 200);
        assert.deepEqual(await localResponse.json(), expected);
        const response = await app.fetch(request, execution);
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), expected);
      }
      assert.equal(completions.length, 2);
      await Promise.all(completions);
      } finally {
        await server.stop(true);
      }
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

  test.each([
    { args: ["--global"], guildId: undefined },
    { args: ["src/index.ts", "--global"], guildId: undefined },
    {
      args: ["--guild", "100000000000000456", "src/index.ts"],
      guildId: "100000000000000456",
    },
    {
      args: ["src/index.ts", "--guild=100000000000000456"],
      guildId: "100000000000000456",
    },
  ])("sync CLI selects scope explicitly: %j", async ({ args, guildId }) => {
    const cwd = await temporaryDirectory();
    await mkdir(join(cwd, "src"));
    await writeFile(
      join(cwd, "src", "index.ts"),
      `
      import assert from "node:assert/strict";
      export const app = {
          fetch() { return new Response(); },
          commands: [{ data: { name: "ping", description: "Ping" } }],
          rest: { async PUT(path, options) {
            assert.equal(path, ${JSON.stringify(
              guildId
                ? "/applications/{application_id}/guilds/{guild_id}/commands"
                : "/applications/{application_id}/commands",
            )});
            assert.deepEqual(options.params.path, ${JSON.stringify({ application_id: "123", ...(guildId ? { guild_id: guildId } : {}) })});
            assert.deepEqual(options.body, [{ name: "ping", description: "Ping" }]);
            return { data: options.body };
          } },
        };
    `,
    );
    await writeFile(
      join(cwd, ".env"),
      "BOT_TOKEN=test-token\nAPPLICATION_ID=123\nGUILD_ID=100000000000000999\nDISCORD_GUILD_ID=100000000000000999\n",
    );
    for (const executable of [runtime, process.execPath]) {
      const result = Bun.spawnSync([executable, entrypoint, "sync", ...args], {
        cwd,
        stdout: "pipe",
        stderr: "pipe",
        env: {
          ...process.env,
          BOT_TOKEN: "test-token",
          APPLICATION_ID: "123",
          GUILD_ID: "100000000000000999",
          DISCORD_GUILD_ID: "100000000000000999",
        },
      });
      expect(result.exitCode, result.stderr.toString()).toBe(0);
      expect(result.stdout.toString()).toContain(
        `Synced 1 commands (${guildId ? `guild ${guildId}` : "global"}).`,
      );
    }
  });

  test("sync CLI rejects missing, conflicting, and invalid scope arguments before loading the app", async () => {
    const cwd = await temporaryDirectory();
    await mkdir(join(cwd, "src"));
    await writeFile(
      join(cwd, "src", "index.ts"),
      'throw new Error("App must not be loaded");',
    );
    for (const args of [
      [],
      ["--global", "--guild", "100000000000000456"],
      ["--guild"],
      ["--guild", ""],
      ["--guild", "not-an-id"],
      ["--guild", "123"],
      ["--guild", "100000000000000000000"],
      ["--gloabl"],
      ["--global", "one.ts", "two.ts"],
    ]) {
      const result = run(cwd, ["sync", ...args], entrypoint, process.execPath);
      expect(result.exitCode).toBe(1);
      expect(result.stderr.toString()).toContain("Usage:");
      expect(result.stderr.toString()).not.toContain("App must not be loaded");
    }
    const help = run(cwd, ["sync", "--help"], entrypoint, process.execPath);
    expect(help.exitCode).toBe(0);
    expect(help.stdout.toString()).toContain("--global | --guild <id>");
  });

  test("the dev CLI hot-reloads a project inside the checkout without watcher warnings", async () => {
    const cwd = await temporaryDirectory(packageDirectory);
    const entry = join(cwd, "index.ts");
    const source = (message: string) => `
    setTimeout(() => process.exit(0), 1200);
    export const app = {
      fetch(request, execution) {
        execution.waitUntil(Promise.resolve());
        return new Response(${JSON.stringify(message)} + process.env.PUBLIC_KEY);
      }
    };`;
    await writeFile(entry, source("before:"));
    const child = Bun.spawn([process.execPath, entrypoint, "dev", entry], {
      cwd,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, PUBLIC_KEY: "test-key", PORT: "0" },
    });
    const errors = new Response(child.stderr).text();
    try {
      const reader = child.stdout.getReader();
      const first = await reader.read();
      const output = new TextDecoder().decode(first.value);
      const url = output.match(/http:\/\/127\.0\.0\.1:\d+\/interactions/)?.[0];
      expect(url, output || (await errors)).toBeDefined();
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
    expect(await errors).not.toContain("will not be watched");
    expect(child.exitCode).toBe(0);
  });
});
