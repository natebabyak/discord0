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

async function temporaryDirectory() {
  const directory = await mkdtemp(join(tmpdir(), "discord0-create-"));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(async () => {
  for (const directory of temporaryDirectories.splice(0)) {
    // Only recursively remove the exact temporary root owned by this test.
    const absolute = resolve(directory);
    if (
      dirname(absolute) !== resolve(tmpdir()) ||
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
    for (const args of [[], [""], ["create"], ["--force"], ["one", "two"]]) {
      const result = run(cwd, args);
      expect(result.exitCode).toBe(1);
      expect(result.stderr.toString()).toContain("Usage:");
    }
    expect(await readdir(cwd)).toEqual([]);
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
    const result = run(cwd, [target], copiedEntrypoint);
    expect(result.exitCode).toBe(1);
    expect(result.stderr.toString()).toContain("outside the template");
    await expect(lstat(target)).rejects.toMatchObject({ code: "ENOENT" });
  });

  test("the generated source type-checks and its example task runs without installing", async () => {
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
            "discord0/core": [join(packageDirectory, "src", "client", "index.ts")],
            "discord0/commands/sync": [join(packageDirectory, "src", "commands", "sync-commands.ts")],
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
    const task = Bun.spawnSync(
      [
        process.execPath,
        "run",
        "--tsconfig-override",
        config,
        "src/run-task.ts",
        "digest",
      ],
      { cwd: project, stdout: "pipe", stderr: "pipe" },
    );
    expect(task.exitCode, task.stdout.toString() + task.stderr.toString()).toBe(
      0,
    );
    expect(task.stdout.toString()).toContain("Build the daily digest here.");
  });
});
