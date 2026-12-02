import { afterEach, expect, test } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { deploy, parseDeployArgs } from "../bin/deploy";
import {
  buildDeployment,
  deploymentEndpoint,
  deploymentHint,
  eventsEndpoint,
  type HostedAdapter,
  loadAdapter,
  readAppData,
  webhookEndpoints,
} from "../src/deploy";
import { addDevCommand } from "../src/package-manager";

const roots: string[] = [];
const cli = fileURLToPath(new URL("../bin/cli.ts", import.meta.url));

/** The fake adapter, with the runtime installed in `cwd`. */
const fake = (cwd: string) =>
  ({
    name: "fake",
    runtime: {
      module: join(cwd, "node_modules/@discord0/adapter-fake/index.js"),
      export: "fake",
    },
    platform: "browser",
    output: "fn/handler.mjs",
    entry: "export const marker = 1; export { handler };",
    files: ({ name }) => ({ "config.json": JSON.stringify({ name }) }),
    command: ({ prod }) => ["fake-cli", "deploy", ...(prod ? ["--prod"] : [])],
    urlPatterns: [String.raw`Live at (https://\S+)`],
    urlHint: "the fake dashboard",
  }) satisfies HostedAdapter;

/** A project with an app and a fake @discord0/adapter-fake installed. */
async function project() {
  const cwd = await mkdtemp(join(tmpdir(), "discord0-deploy-"));
  roots.push(cwd);
  await mkdir(join(cwd, "src"));
  await writeFile(
    join(cwd, "package.json"),
    JSON.stringify({ name: "Test Bot" }),
  );
  await writeFile(
    join(cwd, ".env"),
    "DEPLOY_TEST_SECRET=never-copy-this-secret\n",
  );
  await writeFile(
    join(cwd, "src", "index.ts"),
    `
    export default { async fetch(request, execution) {
      execution.waitUntil(Promise.resolve());
      return new Response(await request.text(), {
        status: 202, headers: { "x-runtime": process.env.DEPLOY_TEST_SECRET ?? "runtime" },
      });
    } };
  `,
  );
  const adapter = join(cwd, "node_modules", "@discord0", "adapter-fake");
  await mkdir(adapter, { recursive: true });
  await writeFile(
    join(adapter, "package.json"),
    JSON.stringify({
      name: "@discord0/adapter-fake",
      type: "module",
      exports: { ".": "./index.js" },
    }),
  );
  await writeFile(
    join(adapter, "index.js"),
    `export const fake = (app) => ({ fetch: (request, ctx) => app.fetch(request, ctx) });
    export default () => ({
      name: "fake", platform: "browser", output: "fn/handler.mjs",
      runtime: { module: import.meta.url, export: "fake" },
      files: () => ({}), command: ({ prod }) => ["fake-cli", "deploy", ...(prod ? ["--prod"] : [])],
      urlPatterns: [String.raw\`Live at (https://\\S+)\`], urlHint: "the fake dashboard",
    });`,
  );
  return cwd;
}

afterEach(async () => {
  for (const root of roots.splice(0)) {
    const target = resolve(root);
    if (
      dirname(target) !== resolve(tmpdir()) ||
      !basename(target).startsWith("discord0-deploy-")
    )
      throw new Error("Unexpected cleanup target");
    await rm(target, { recursive: true, force: true });
  }
});

test("builds the default export through the adapter without copying secrets", async () => {
  const cwd = await project();
  const adapter = fake(cwd);
  const built = await buildDeployment(adapter, "src/index.ts", cwd);
  expect(built.directory).toBe(join(cwd, ".discord0", "fake"));
  const code = await readFile(join(built.directory, "fn/handler.mjs"), "utf8");
  expect(code).toContain("process.env.DEPLOY_TEST_SECRET");
  expect(code).not.toContain("never-copy-this-secret");
  expect(await readdir(built.directory)).not.toContain(".env");
  expect(await Bun.file(join(built.directory, "config.json")).json()).toEqual({
    name: "test-bot",
  });
  const module = await import(
    pathToFileURL(join(built.directory, "fn/handler.mjs")).href
  );
  expect(module.marker).toBe(1);
  const lifetimes: Promise<void>[] = [];
  const response = await module.default.fetch(
    new Request("https://bot.example/interactions", {
      method: "POST",
      body: "unchanged",
    }),
    { waitUntil: (p: Promise<void>) => lifetimes.push(p) },
  );
  expect(response.status).toBe(202);
  expect(await response.text()).toBe("unchanged");
  expect(lifetimes).toHaveLength(1);
  // Rebuilds retain provider project links.
  await writeFile(join(built.directory, "keep-link.json"), "{}");
  await buildDeployment(adapter, "src/index.ts", cwd);
  expect(await Bun.file(join(built.directory, "keep-link.json")).exists()).toBe(
    true,
  );
});

test("build failures keep the previous bundle and generated files stay contained", async () => {
  const cwd = await project();
  const adapter = await loadAdapter("fake", cwd);
  const built = await buildDeployment(adapter, "src/index.ts", cwd);
  const previous = await readFile(
    join(built.directory, "fn/handler.mjs"),
    "utf8",
  );
  // The app is read before bundling, so a syntax error fails there.
  await writeFile(join(cwd, "src/index.ts"), "export default ;");
  await expect(buildDeployment(adapter, "src/index.ts", cwd)).rejects.toThrow(
    "Unexpected ;",
  );
  expect(await readFile(join(built.directory, "fn/handler.mjs"), "utf8")).toBe(
    previous,
  );
  await expect(
    buildDeployment(adapter, ".discord0/fake/fn/handler.mjs", cwd),
  ).rejects.toThrow("outside .discord0");
  await writeFile(join(cwd, "src/index.ts"), "export default { fetch() {} };");
  await expect(
    buildDeployment(
      { ...adapter, files: () => ({ "../escape": "" }) },
      "src/index.ts",
      cwd,
    ),
  ).rejects.toThrow("outside its directory");
});

test("resolves @discord0/adapter-<name> from the project and explains missing installs", async () => {
  const cwd = await project();
  const adapter = await loadAdapter("fake", cwd);
  expect(adapter.runtime.module).toEndWith(
    join("@discord0", "adapter-fake", "index.js"),
  );
  expect(adapter.name).toBe("fake");
  await expect(loadAdapter("cloudflare", cwd)).rejects.toThrow(
    addDevCommand("@discord0/adapter-cloudflare"),
  );
  const install = async (name: string, source: string) => {
    const directory = join(cwd, "node_modules", "@discord0", `adapter-${name}`);
    await mkdir(directory, { recursive: true });
    await writeFile(
      join(directory, "package.json"),
      JSON.stringify({ name: `@discord0/adapter-${name}`, main: "index.js" }),
    );
    await writeFile(join(directory, "index.js"), source);
  };
  await install("named", "export const named = () => {};");
  await expect(loadAdapter("named", cwd)).rejects.toThrow(
    "@discord0/adapter-named must export default an adapter function",
  );
  await install("empty", "export default () => ({});");
  await expect(loadAdapter("empty", cwd)).rejects.toThrow(
    "@discord0/adapter-empty's default export must be an adapter",
  );
});

test("parses deploy arguments and forwards provider flags only after --", () => {
  expect(
    parseDeployArgs([
      "vercel",
      "custom.ts",
      "--dry-run",
      "--guild",
      "100000000000000456",
      "--",
      "--prod",
    ]),
  ).toMatchObject({
    adapter: "vercel",
    entry: "custom.ts",
    dryRun: true,
    prod: false,
    guild: "100000000000000456",
    sync: true,
    providerArgs: ["--prod"],
  });
  expect(parseDeployArgs(["netlify", "--prod", "--no-sync"])).toMatchObject({
    entry: undefined,
    prod: true,
    sync: false,
  });
  expect(parseDeployArgs(["--scope", "guild"])).toMatchObject({
    adapter: undefined,
    scope: "guild",
  });
  for (const args of [
    ["Bad Name"],
    ["vercel", "--scope", "everywhere"],
    ["vercel", "--scope", "global", "--guild", "100000000000000456"],
    ["vercel", "a", "b"],
    ["netlify", "--unknown"],
    ["netlify", "--guild", "123"],
  ])
    expect(() => parseDeployArgs(args)).toThrow();
});

test("the CLI dry run builds from the project without uploading", async () => {
  const cwd = await project();
  const result = Bun.spawnSync(
    [process.execPath, cli, "deploy", "fake", "--prod", "--dry-run"],
    {
      cwd,
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  expect(result.exitCode, result.stderr.toString()).toBe(0);
  expect(result.stdout.toString()).toContain("npx fake-cli deploy --prod");
  const missing = Bun.spawnSync([process.execPath, cli, "deploy", "nowhere"], {
    cwd,
    env: {
      ...process.env,
      npm_config_user_agent: "pnpm/10.0.0 npm/? node/v24.0.0",
    },
    stdout: "pipe",
    stderr: "pipe",
  });
  expect(missing.exitCode).toBe(1);
  expect(missing.stderr.toString()).toContain(
    "pnpm add -D @discord0/adapter-nowhere",
  );
});

test("deploys, prints the endpoint or hint, then syncs commands", async () => {
  const cwd = await project();
  const calls: unknown[] = [];
  const options = (output: string, exitCode = 0, synced = 0) => ({
    cwd,
    run: async (command: string[], directory: string) => {
      calls.push({ command: command.slice(1), directory });
      return { exitCode, output };
    },
    sync: async (entry: string, project: string, guild: string | undefined) => {
      calls.push({ sync: [entry, project, guild] });
      return synced;
    },
  });
  const log = console.log;
  const error = console.error;
  const lines: string[] = [];
  console.log = (...args) => lines.push(args.join(" "));
  console.error = (...args) => lines.push(args.join(" "));
  try {
    expect(
      await deploy(
        ["fake", "--prod", "--", "--yes"],
        options("Live at https://bot.example.com/x"),
      ),
    ).toBe(0);
    expect(
      await deploy(["fake", "--guild", "100000000000000456"], options("done")),
    ).toBe(0);
    expect(await deploy(["fake", "--no-sync"], options("done"))).toBe(0);
    expect(
      await deploy(["fake"], options("Live at https://a.example", 7)),
    ).toBe(7);
    expect(await deploy(["fake"], options("done", 0, 3))).toBe(3);
    expect(await deploy(["fake", "--dry-run"], options("unused"))).toBe(0);
  } finally {
    console.log = log;
    console.error = error;
  }
  const directory = join(cwd, ".discord0", "fake");
  expect(calls).toEqual([
    { command: ["x", "fake-cli", "deploy", "--prod", "--yes"], directory },
    { sync: ["src/index.ts", cwd, undefined] },
    { command: ["x", "fake-cli", "deploy"], directory },
    { sync: ["src/index.ts", cwd, "100000000000000456"] },
    { command: ["x", "fake-cli", "deploy"], directory },
    { command: ["x", "fake-cli", "deploy"], directory },
    { command: ["x", "fake-cli", "deploy"], directory },
    { sync: ["src/index.ts", cwd, undefined] },
  ]);
  const text = lines.join("\n");
  expect(text).toContain(
    "Interactions endpoint: https://bot.example.com/interactions",
  );
  expect(text).toContain(deploymentHint(fake(cwd)));
  expect(text).toContain("command sync failed");
  expect(text).not.toContain("https://a.example/interactions");
});

test("deploy takes the adapter, entry, and sync scope from discord0.config.ts", async () => {
  // Bun caches imported modules by path, so each config gets its own project.
  const configured = async (sync: string) => {
    const cwd = await project();
    await rename(join(cwd, "src", "index.ts"), join(cwd, "src", "bot.ts"));
    await writeFile(
      join(cwd, "discord0.config.ts"),
      `import adapter from "@discord0/adapter-fake";
export default { entry: "src/bot.ts", adapter: adapter(), guild: "100000000000000789", sync: ${sync} };`,
    );
    return cwd;
  };
  const calls: unknown[] = [];
  const options = (cwd: string) => ({
    cwd,
    interactive: false,
    run: async () => ({ exitCode: 0, output: "done" }),
    sync: async (
      entry: string,
      _project: string,
      guild: string | undefined,
    ) => {
      calls.push([entry, guild]);
      return 0;
    },
  });
  const log = console.log;
  console.log = () => {};
  try {
    const guild = options(await configured(`{ deploy: "guild" }`));
    expect(await deploy([], guild)).toBe(0);
    // Flags override the configured scope.
    expect(await deploy(["--scope", "global"], guild)).toBe(0);
    expect(await deploy(["fake", "src/bot.ts", "--no-sync"], guild)).toBe(0);
    const off = options(await configured(`{ deploy: false }`));
    expect(await deploy([], off)).toBe(0);
    expect(await deploy(["--guild", "100000000000000456"], off)).toBe(0);
    const empty = options(await project());
    await writeFile(
      join(empty.cwd, "discord0.config.ts"),
      "export default {};",
    );
    await expect(deploy([], empty)).rejects.toThrow("Choose an adapter");
    await expect(deploy(["fake", "--scope", "guild"], empty)).rejects.toThrow(
      "Guild sync needs --guild",
    );
  } finally {
    console.log = log;
  }
  expect(calls).toEqual([
    ["src/bot.ts", "100000000000000789"],
    ["src/bot.ts", undefined],
    ["src/bot.ts", "100000000000000456"],
  ]);
});

test("self-hosted adapters build a server, print how to start it, and never upload", async () => {
  const cwd = await project();
  const runtime = join(cwd, "node_modules/@discord0/adapter-fake/index.js");
  await writeFile(
    join(cwd, "discord0.config.ts"),
    `export default { adapter: {
      name: "server", platform: "node", output: "index.mjs", start: ["node", "index.mjs"],
      runtime: { module: ${JSON.stringify(runtime)}, export: "fake" },
    } };`,
  );
  const calls: unknown[] = [];
  const options = {
    cwd,
    run: async (command: string[]) => {
      calls.push(command);
      return { exitCode: 0, output: "" };
    },
    sync: async (entry: string) => {
      calls.push({ sync: entry });
      return 0;
    },
  };
  const log = console.log;
  const lines: string[] = [];
  console.log = (...args) => lines.push(args.join(" "));
  try {
    expect(await deploy(["--dry-run"], options)).toBe(0);
    expect(await deploy(["--prod"], options)).toBe(0);
  } finally {
    console.log = log;
  }
  expect(calls).toEqual([{ sync: "src/index.ts" }]);
  expect(lines.join("\n")).toContain(
    "Start it from that directory with: node index.mjs",
  );
  const server = await import(
    pathToFileURL(join(cwd, ".discord0", "server", "index.mjs")).href
  );
  expect(typeof server.default.fetch).toBe("function");
});

test("endpoint detection accepts only credential-free HTTPS URLs", () => {
  const patterns = { ...fake(""), urlPatterns: [String.raw`URL: (\S+)`] };
  expect(
    deploymentEndpoint(patterns, "\x1b[32mURL: https://ok.example/\x1b[0m"),
  ).toBe("https://ok.example/interactions");
  for (const output of [
    "URL: http://insecure.example",
    "URL: https://user:pass@secret.example",
    "URL: not-a-url",
    "nothing here",
  ])
    expect(deploymentEndpoint(patterns, output)).toBeUndefined();
});

test("provider output is mirrored before exit and stdin remains inherited", async () => {
  const cwd = await project();
  const deployment = fileURLToPath(
    new URL("../bin/deploy.ts", import.meta.url),
  );
  await writeFile(
    join(cwd, "provider.ts"),
    `
    process.stdout.write("Choose project: ");
    for await (const chunk of process.stdin) {
      if (chunk.toString().trim() !== "test-project") process.exit(9);
      process.stderr.write("Provider diagnostic\\n");
      process.stdout.write("https://bot.vercel.app");
      process.exit(0);
    }
    process.exit(8);
  `,
  );
  await writeFile(
    join(cwd, "verify.ts"),
    `
    import assert from "node:assert/strict";
    import { runProvider } from ${JSON.stringify(deployment)};
    const result = await runProvider([process.execPath, "provider.ts"], process.cwd());
    assert.equal(result.exitCode, 0);
    assert.ok(result.output.includes("https://bot.vercel.app"));
    assert.ok(result.output.includes("Provider diagnostic"));
  `,
  );
  const child = Bun.spawn([process.execPath, "--no-env-file", "verify.ts"], {
    cwd,
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });
  try {
    const reader = child.stdout.getReader();
    const prompt = await reader.read();
    expect(new TextDecoder().decode(prompt.value)).toBe("Choose project: ");
    child.stdin.write("test-project\n");
    child.stdin.end();
    const rest = await new Response(
      new ReadableStream({
        async start(controller) {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            controller.enqueue(value);
          }
          controller.close();
        },
      }),
    ).text();
    const stderr = await new Response(child.stderr).text();
    expect(await child.exited, stderr).toBe(0);
    expect(rest).toContain("https://bot.vercel.app");
    expect(stderr).toContain("Provider diagnostic");
  } finally {
    child.kill();
  }
}, 10_000);

test.skipIf(process.platform === "win32")(
  "terminal capture preserves interactive prompts and restores terminal mode",
  async () => {
    const cwd = await project();
    const deployment = fileURLToPath(
      new URL("../bin/deploy.ts", import.meta.url),
    );
    await writeFile(
      join(cwd, "provider.ts"),
      `
    import assert from "node:assert/strict";
    assert.ok(process.stdin.isTTY && process.stdout.isTTY && process.stderr.isTTY);
    process.stdout.write("Choose project: ");
    for await (const chunk of process.stdin) {
      if (chunk.toString().trim() !== "test-project") process.exit(9);
      process.stdout.write("Production: https://bot.vercel.app\\n");
      process.exit(0);
    }
  `,
    );
    await writeFile(
      join(cwd, "verify.ts"),
      `
    import assert from "node:assert/strict";
    import { runProvider } from ${JSON.stringify(deployment)};
    const wasRaw = process.stdin.isRaw;
    const result = await runProvider([process.execPath, "provider.ts"], process.cwd());
    assert.equal(result.exitCode, 0);
    assert.ok(result.output.includes("https://bot.vercel.app"));
    assert.equal(process.stdin.isRaw, wasRaw);
    console.log("Terminal restored");
  `,
    );
    let output = "";
    let answered = false;
    await using terminal = new Bun.Terminal({
      data(term, chunk) {
        output += new TextDecoder().decode(chunk);
        if (!answered && output.includes("Choose project: ")) {
          answered = true;
          term.write("test-project\n");
        }
      },
    });
    const child = Bun.spawn([process.execPath, "--no-env-file", "verify.ts"], {
      cwd,
      terminal,
    });
    try {
      const code = await child.exited;
      expect(code, output).toBe(0);
      expect(output).toContain("Terminal restored");
      expect(output).toContain("Production: https://bot.vercel.app");
    } finally {
      child.kill();
    }
  },
  10_000,
);

/** An app entry with tasks, importing this checkout's discord0. */
const taskApp = (tasks: string, path = "/interactions") => `
  import { Discord } from ${JSON.stringify(fileURLToPath(new URL("../src/index.ts", import.meta.url)))};
  console.log("loading app");
  const app = new Discord({ path: ${JSON.stringify(path)} });
  ${tasks}
  export default app;
`;

test("reads app.tasks from the entry and hands them to the adapter's files", async () => {
  const cwd = await project();
  expect(await readAppData("src/index.ts", cwd)).toEqual({
    interactionsPath: "/interactions",
    tasks: [],
    webhooks: [],
  });
  await writeFile(
    join(cwd, "src", "index.ts"),
    taskApp(`
      app.task("standup", "0 13 * * 1-5", () => {});
      app.task({ name: "digest", expression: "0 9 * * *", timezone: "Etc/UTC" }, () => {});
    `),
  );
  const tasks = [
    { name: "standup", expression: "0 13 * * 1-5", timezone: "UTC" },
    { name: "digest", expression: "0 9 * * *", timezone: "Etc/UTC" },
  ];
  expect((await readAppData("src/index.ts", cwd)).tasks).toEqual(tasks);
  const seen: unknown[] = [];
  const adapter: HostedAdapter = {
    ...fake(cwd),
    files: (project) => {
      seen.push(project);
      return Object.fromEntries(
        project.tasks.map((task) => [
          `tasks/${task.name}.txt`,
          task.expression,
        ]),
      );
    },
    tasks: { timezones: false, notes: (tasks) => [`${tasks.length} tasks`] },
  };
  const built = await buildDeployment(adapter, "src/index.ts", cwd);
  expect(seen).toEqual([
    {
      name: "test-bot",
      interactionsPath: "/interactions",
      tasks,
      webhooks: [],
    },
  ]);
  expect(built.tasks).toEqual(tasks);
  expect(built.notes).toEqual(["2 tasks"]);
  expect(
    await readFile(join(built.directory, "tasks/standup.txt"), "utf8"),
  ).toBe("0 13 * * 1-5");

  // Removing a task removes its generated file; other files stay.
  await writeFile(join(built.directory, "keep-link.json"), "{}");
  await writeFile(
    join(cwd, "src", "index.ts"),
    taskApp(`app.task("digest", "0 9 * * *", () => {});`),
  );
  await buildDeployment(adapter, "src/index.ts", cwd);
  expect(await readdir(join(built.directory, "tasks"))).toEqual(["digest.txt"]);
  expect(await Bun.file(join(built.directory, "keep-link.json")).exists()).toBe(
    true,
  );
});

test("rejects tasks an adapter cannot schedule as written", async () => {
  const cwd = await project();
  await writeFile(
    join(cwd, "src", "index.ts"),
    taskApp(
      `app.task({ name: "standup", expression: "0 9 * * 1-5", timezone: "America/Toronto" }, () => {});`,
    ),
  );
  await expect(buildDeployment(fake(cwd), "src/index.ts", cwd)).rejects.toThrow(
    "The fake adapter cannot run scheduled tasks (standup)",
  );
  await expect(
    buildDeployment(
      { ...fake(cwd), tasks: { timezones: false } },
      "src/index.ts",
      cwd,
    ),
  ).rejects.toThrow(
    "Task standup runs in America/Toronto, but fake schedules in UTC only",
  );
  const built = await buildDeployment(
    { ...fake(cwd), tasks: { timezones: true } },
    "src/index.ts",
    cwd,
  );
  expect(built.notes).toEqual([]);
  await writeFile(join(cwd, "src", "index.ts"), "throw new Error('no env');");
  await expect(readAppData("src/index.ts", cwd)).rejects.toThrow("no env");
});

test("the CLI dry run lists scheduled tasks and the adapter's notes", async () => {
  const cwd = await project();
  await writeFile(
    join(cwd, "src", "index.ts"),
    taskApp(`app.task("standup", "0 13 * * 1-5", () => {});`),
  );
  const runtime = join(cwd, "node_modules/@discord0/adapter-fake/index.js");
  await writeFile(
    join(cwd, "discord0.config.ts"),
    `export default { adapter: {
      name: "fake", platform: "browser", output: "fn/handler.mjs",
      runtime: { module: ${JSON.stringify(runtime)}, export: "fake" },
      command: () => ["fake-cli", "deploy"], urlPatterns: [], urlHint: "",
      tasks: { timezones: false, notes: () => ["Plans have limits."] },
    } };`,
  );
  const result = Bun.spawnSync([process.execPath, cli, "deploy", "--dry-run"], {
    cwd,
    stdout: "pipe",
    stderr: "pipe",
  });
  expect(result.exitCode, result.stderr.toString()).toBe(0);
  const output = result.stdout.toString();
  expect(output).toContain("Scheduled 1 task:\n  standup  0 13 * * 1-5  (UTC)");
  expect(output).toContain("Note: Plans have limits.");
});

test("reads app.webhooks, hands them to the adapter, and prints their URLs", async () => {
  const cwd = await project();
  await writeFile(
    join(cwd, "src", "index.ts"),
    taskApp(
      `
      app.webhook("/webhooks/github", { verify: false }, () => new Response("ok"));
      app.webhook("/hooks/custom", { verify: false, methods: ["PUT"] }, () => {});
    `,
      "/discord",
    ),
  );
  const webhooks = [
    { path: "/webhooks/github", methods: ["POST"] },
    { path: "/hooks/custom", methods: ["PUT"] },
  ];
  expect(await readAppData("src/index.ts", cwd)).toEqual({
    interactionsPath: "/discord",
    tasks: [],
    webhooks,
  });
  const seen: unknown[] = [];
  const built = await buildDeployment(
    {
      ...fake(cwd),
      entry: (project) => {
        seen.push(project.webhooks);
        return `export const paths = ${JSON.stringify(project.webhooks.map((w) => w.path))};`;
      },
    },
    "src/index.ts",
    cwd,
  );
  expect(seen).toEqual([webhooks]);
  expect(built.webhooks).toEqual(webhooks);
  expect(built.interactionsPath).toBe("/discord");
  const module = await import(
    pathToFileURL(join(built.directory, "fn/handler.mjs")).href
  );
  expect(module.paths).toEqual(["/webhooks/github", "/hooks/custom"]);
  expect(
    webhookEndpoints("https://bot.example.com/interactions", webhooks),
  ).toEqual([
    "https://bot.example.com/webhooks/github",
    "https://bot.example.com/hooks/custom",
  ]);

  const log = console.log;
  const lines: string[] = [];
  console.log = (...args) => lines.push(args.join(" "));
  try {
    const run = async () => ({
      exitCode: 0,
      output: "Live at https://bot.example.com/",
    });
    const sync = async () => 0;
    expect(await deploy(["fake", "--dry-run"], { cwd, run, sync })).toBe(0);
    expect(await deploy(["fake", "--no-sync"], { cwd, run, sync })).toBe(0);
  } finally {
    console.log = log;
  }
  const text = lines.join("\n");
  expect(text).toContain(
    "Routed 2 webhooks:\n  /webhooks/github  (POST)\n  /hooks/custom  (PUT)",
  );
  expect(text).toContain(
    [
      "Interactions endpoint: https://bot.example.com/discord",
      "Webhook endpoint: https://bot.example.com/webhooks/github",
      "Webhook endpoint: https://bot.example.com/hooks/custom",
    ].join("\n"),
  );
});

test("routes the events endpoint and prints the Webhook Events URL", async () => {
  const cwd = await project();
  await writeFile(
    join(cwd, "src", "index.ts"),
    taskApp(`
      app.event("APPLICATION_AUTHORIZED", () => {});
      app.event("ENTITLEMENT_CREATE", () => {});
    `),
  );
  const events = {
    path: "/events",
    types: ["APPLICATION_AUTHORIZED", "ENTITLEMENT_CREATE"],
  };
  expect(await readAppData("src/index.ts", cwd)).toEqual({
    interactionsPath: "/interactions",
    tasks: [],
    webhooks: [],
    events,
  });
  const seen: unknown[] = [];
  const built = await buildDeployment(
    {
      ...fake(cwd),
      entry: (project) => {
        seen.push(project.webhooks);
        return "";
      },
    },
    "src/index.ts",
    cwd,
  );
  expect(seen).toEqual([[{ path: "/events", methods: ["POST"] }]]);
  expect(built.webhooks).toEqual([]);
  expect(built.events).toEqual(events);
  expect(eventsEndpoint("https://bot.example.com/interactions", events)).toBe(
    "https://bot.example.com/events",
  );

  const log = console.log;
  const lines: string[] = [];
  console.log = (...args) => lines.push(args.join(" "));
  try {
    const run = async () => ({
      exitCode: 0,
      output: "Live at https://bot.example.com/",
    });
    const sync = async () => 0;
    expect(await deploy(["fake", "--no-sync"], { cwd, run, sync })).toBe(0);
  } finally {
    console.log = log;
  }
  const text = lines.join("\n");
  expect(text).toContain(
    "Routed webhook events at /events: APPLICATION_AUTHORIZED, ENTITLEMENT_CREATE",
  );
  expect(text).toContain(
    [
      "Interactions endpoint: https://bot.example.com/interactions",
      "Webhook Events URL: https://bot.example.com/events",
    ].join("\n"),
  );
});
