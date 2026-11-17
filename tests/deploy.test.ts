import { afterEach, expect, test } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  buildDeployment,
  deploymentEndpoint,
  deploymentHint,
  parseDeployArgs,
  type Provider,
} from "../bin/deploy";
import {
  cloudflareAdapter,
  type FetchApplication,
  netlifyAdapter,
  vercelAdapter,
} from "../src";

const roots: string[] = [];
const cli = fileURLToPath(new URL("../bin/create.mjs", import.meta.url));
async function project() {
  const cwd = await mkdtemp(join(tmpdir(), "discord0-deploy-"));
  roots.push(cwd);
  await mkdir(join(cwd, "src"));
  await writeFile(
    join(cwd, "package.json"),
    JSON.stringify({ name: "test-bot" }),
  );
  await writeFile(
    join(cwd, ".env"),
    "DEPLOY_TEST_SECRET=never-copy-this-secret\n",
  );
  await writeFile(
    join(cwd, "src", "index.ts"),
    `
    export const app = { async fetch(request, execution) {
      execution.waitUntil(Promise.resolve());
      return new Response(await request.text(), {
        status: 202, headers: { "x-runtime": process.env.DEPLOY_TEST_SECRET ?? "runtime" },
      });
    } };
  `,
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

test("adapters preserve request, response, this binding, and invocation lifetimes", async () => {
  const request = new Request("https://bot.example/interactions", {
    method: "POST",
    body: "raw body",
  });
  const response = new Response("response", { status: 201 });
  const completion = Promise.resolve();
  const app: FetchApplication = {
    fetch(actual, execution) {
      expect(this).toBe(app);
      expect(actual).toBe(request);
      execution!.waitUntil(completion);
      return response;
    },
  };
  const bindings = { PUBLIC_KEY: "key" };
  const worker = cloudflareAdapter((env: typeof bindings) => {
    expect(env).toBe(bindings);
    return app;
  });
  for (const provider of ["cloudflare", "netlify", "vercel"]) {
    for (let invocation = 0; invocation < 2; invocation++) {
      const promises: Promise<void>[] = [];
      const context = {
        waitUntil(promise: Promise<void>) {
          expect(this).toBe(context);
          promises.push(promise);
        },
      };
      const result =
        provider === "cloudflare"
          ? worker.fetch(request, bindings, context)
          : provider === "netlify"
            ? netlifyAdapter(app)(request, context)
            : vercelAdapter(app, (promise) => context.waitUntil(promise)).fetch(
                request,
              );
      expect(await result).toBe(response);
      expect(promises).toEqual([completion]);
    }
  }
});

test.each(["cloudflare", "vercel", "netlify"] as Provider[])(
  "%s builds an executable deployment without copying secrets",
  async (provider) => {
    const cwd = await project();
    const built = await buildDeployment(provider, "src/index.ts", cwd);
    const file =
      provider === "cloudflare"
        ? "worker.mjs"
        : provider === "vercel"
          ? "api/interactions.mjs"
          : "functions/interactions.mjs";
    const code = await readFile(join(built.directory, file), "utf8");
    expect(code).toContain("process.env.DEPLOY_TEST_SECRET");
    expect(code).not.toContain("never-copy-this-secret");
    expect(await readdir(built.directory)).not.toContain(".env");
    expect(built.command).toEqual([
      "x",
      provider === "cloudflare"
        ? "wrangler"
        : provider === "netlify"
          ? "netlify-cli"
          : "vercel",
      "deploy",
    ]);
    if (provider === "cloudflare") {
      const config = await Bun.file(
        join(built.directory, "wrangler.json"),
      ).json();
      expect(config.main).toBe(file);
      expect(config.compatibility_flags).toContain("nodejs_compat");
    } else if (provider === "vercel") {
      expect(
        (await Bun.file(join(built.directory, "vercel.json")).json()).rewrites,
      ).toEqual([
        { source: "/interactions", destination: "/api/interactions" },
      ]);
      // Stand in for Vercel's invocation-local SDK, without installing or contacting it.
      const sdk = join(built.directory, "node_modules", "@vercel", "functions");
      await mkdir(sdk, { recursive: true });
      await writeFile(
        join(sdk, "package.json"),
        '{"type":"module","exports":"./index.js"}',
      );
      await writeFile(
        join(sdk, "index.js"),
        "export const promises = []; export const waitUntil = p => promises.push(p);",
      );
    } else {
      expect(
        await readFile(join(built.directory, "netlify.toml"), "utf8"),
      ).toContain('directory = "functions"');
    }
    const module = await import(
      pathToFileURL(join(built.directory, file)).href
    );
    const promises: Promise<void>[] = [];
    const context = {
      waitUntil(p: Promise<void>) {
        expect(this).toBe(context);
        promises.push(p);
      },
    };
    const request = new Request("https://bot.example/interactions", {
      method: "POST",
      body: "unchanged",
    });
    const response = await (provider === "cloudflare"
      ? module.default.fetch(request, {}, context)
      : provider === "netlify"
        ? module.default(request, context)
        : module.default.fetch(request));
    expect(response.status).toBe(202);
    expect(await response.text()).toBe("unchanged");
    if (provider === "vercel") {
      const sdk = await import(
        pathToFileURL(
          join(built.directory, "node_modules/@vercel/functions/index.js"),
        ).href
      );
      expect(sdk.promises).toHaveLength(1);
    } else expect(promises).toHaveLength(1);
    if (provider === "netlify")
      expect(module.config.path).toBe("/interactions");
    // Rebuilds retain provider project links.
    await writeFile(join(built.directory, "keep-link.json"), "{}");
    await buildDeployment(provider, "src/index.ts", cwd);
    expect(
      await Bun.file(join(built.directory, "keep-link.json")).exists(),
    ).toBe(true);
  },
);

test("deploy CLI validates arguments and forwards provider flags only after --", () => {
  expect(
    parseDeployArgs(["vercel", "custom.ts", "--dry-run", "--", "--prod"]),
  ).toMatchObject({
    provider: "vercel",
    entry: "custom.ts",
    dryRun: true,
    prod: false,
    providerArgs: ["--prod"],
  });
  for (const provider of ["cloudflare", "vercel", "netlify"]) {
    expect(parseDeployArgs([provider, "--prod"])).toMatchObject({
      provider,
      prod: true,
      providerArgs: [],
    });
    expect(parseDeployArgs([provider])).toMatchObject({ prod: false });
  }
  for (const args of [
    [],
    ["aws"],
    ["vercel", "a", "b"],
    ["netlify", "--unknown"],
  ])
    expect(() => parseDeployArgs(args)).toThrow();
});

test("deploy CLI builds from another cwd without uploading and propagates provider exit codes", async () => {
  const cwd = await project();
  const result = Bun.spawnSync(
    [process.execPath, cli, "deploy", "netlify", "--dry-run"],
    { cwd, stdout: "pipe", stderr: "pipe" },
  );
  expect(result.exitCode, result.stderr.toString()).toBe(0);
  expect(result.stdout.toString()).toContain("bun x netlify-cli deploy");
  const deployment = fileURLToPath(
    new URL("../bin/deploy.ts", import.meta.url),
  ).replaceAll("\\", "/");
  await writeFile(
    join(cwd, "verify.ts"),
    `
    import assert from "node:assert/strict";
    import { deploy } from ${JSON.stringify(deployment)};
    process.exitCode = await deploy(["vercel", "--", "--prod", "--yes"], async (command, cwd) => {
      assert.deepEqual(command.slice(1), ["x", "vercel", "deploy", "--prod", "--yes"]);
      assert.ok(cwd.replaceAll("\\\\", "/").endsWith("/.discord0/vercel"));
      return { exitCode: 7, output: "https://failed.vercel.app" };
    });
  `,
  );
  const deployed = Bun.spawnSync(
    [process.execPath, "--no-env-file", "verify.ts"],
    { cwd, stdout: "pipe", stderr: "pipe" },
  );
  expect(deployed.exitCode, deployed.stderr.toString()).toBe(7);
  expect(deployed.stdout.toString()).not.toContain("Interactions endpoint:");
  expect(deployed.stdout.toString()).not.toContain("Could not find");
});

test.each([
  {
    provider: "vercel",
    output:
      '{"status":"ok","deployment":{"url":"https://bot-abc.vercel.app","productionUrl":"https://bot.example.com","inspectorUrl":"https://vercel.com/team/bot/abc"}}',
    endpoint: "https://bot.example.com/interactions",
  },
  {
    provider: "vercel",
    output:
      '{"deployment":{"url":"https://bot-abc.vercel.app","productionUrl":null}}',
    endpoint: "https://bot-abc.vercel.app/interactions",
  },
  {
    provider: "netlify",
    output:
      '{"deploy_url":"https://abc--bot.netlify.app","url":"https://bot.example.com","logs":"https://app.netlify.com/sites/bot/deploys/abc"}',
    endpoint: "https://bot.example.com/interactions",
  },
  {
    provider: "netlify",
    output:
      '{"deploy_url":"https://abc--bot.netlify.app","logs":"https://app.netlify.com/sites/bot/deploys/abc"}',
    endpoint: "https://abc--bot.netlify.app/interactions",
  },
  {
    provider: "cloudflare",
    output:
      "Read https://developers.cloudflare.com/workers/\nUploaded test-bot (1.20 sec)\nDeployed test-bot triggers (0.25 sec)\n  https://test-bot.example.workers.dev\nCurrent Version ID: test-version",
    endpoint: "https://test-bot.example.workers.dev/interactions",
  },
  {
    provider: "vercel",
    output:
      "Inspect: https://vercel.com/team/bot/abc [2s]\n✅ Production: https://bot-abc-team.vercel.app [5s]\n🔗 Aliased: https://bot.example.com [5s]\n",
    endpoint: "https://bot.example.com/interactions",
  },
  {
    provider: "vercel",
    output:
      "https://bot-abc-team.vercel.app\nInspect: https://vercel.com/team/bot/abc [2s]\nPreview: https://bot-abc-team.vercel.app [5s]",
    endpoint: "https://bot-abc-team.vercel.app/interactions",
  },
  {
    provider: "netlify",
    output:
      "Build logs: https://app.netlify.com/sites/bot/deploys/abc\nWebsite URL: https://bot.example.com\nUnique deploy URL: https://abc--bot.netlify.app\n",
    endpoint: "https://bot.example.com/interactions",
  },
  {
    provider: "netlify",
    output:
      "Website draft URL: https://abc--bot.netlify.app\nWebsite URL: https://bot.netlify.app\n",
    endpoint: "https://abc--bot.netlify.app/interactions",
  },
  {
    provider: "netlify",
    output:
      "Production URL: <https://bot.example.com/>\nUnique deploy URL: <https://abc--bot.netlify.app>\n",
    endpoint: "https://bot.example.com/interactions",
  },
  {
    provider: "netlify",
    output:
      "╭──────────────────────╮\n│ Deployed draft to https://abc--bot.netlify.app │\n╰──────────────────────╯",
    endpoint: "https://abc--bot.netlify.app/interactions",
  },
] satisfies { provider: Provider; output: string; endpoint: string }[])(
  "$provider extracts the deployment endpoint from provider output",
  ({ provider, output, endpoint }) => {
    expect(deploymentEndpoint(provider, output)).toBe(endpoint);
    expect(deploymentEndpoint(provider, `\x1b[32m${output}\x1b[0m`)).toBe(
      endpoint,
    );
  },
);

test.each(["cloudflare", "vercel", "netlify"] satisfies Provider[])(
  "%s falls back when output has no deployment URL",
  (provider) => {
    expect(
      deploymentEndpoint(provider, "Deploy complete. No public URL available."),
    ).toBeUndefined();
    expect(
      deploymentEndpoint(
        provider,
        "Docs: https://example.com/docs\nDashboard: https://example.com/project",
      ),
    ).toBeUndefined();
    expect(deploymentHint(provider)).toContain("append /interactions");
    expect(deploymentHint(provider)).toContain(
      {
        cloudflare: "*.workers.dev",
        vercel: "Production domain",
        netlify: "netlify-cli status",
      }[provider],
    );
  },
);

test("extracts the endpoint from captured Wrangler output and handles captured Netlify output without a URL", async () => {
  // Captured on Nov 17, 2026 from a packed starter; claim credentials omitted.
  const wrangler = await Bun.file(
    new URL("./fixtures/deploy/wrangler-4.164.0.txt", import.meta.url),
  ).text();
  const netlify = await Bun.file(
    new URL("./fixtures/deploy/netlify-27.20.0-no-url.txt", import.meta.url),
  ).text();
  expect(deploymentEndpoint("cloudflare", wrangler)).toBe(
    "https://nat183-verification.internal-form-712.workers.dev/interactions",
  );
  expect(deploymentEndpoint("netlify", netlify)).toBeUndefined();
});

test.each(["cloudflare", "vercel", "netlify"] satisfies Provider[])(
  "%s keeps preview defaults, forwards --prod, and reports successful endpoints or hints",
  async (provider) => {
    const cwd = await project();
    const deployment = fileURLToPath(
      new URL("../bin/deploy.ts", import.meta.url),
    );
    const output = {
      cloudflare: "https://bot.example.workers.dev",
      vercel: "https://bot.vercel.app",
      netlify: "Website URL: https://bot.netlify.app",
    }[provider];
    await writeFile(
      join(cwd, "verify.ts"),
      `
      import assert from "node:assert/strict";
      import { deploy } from ${JSON.stringify(deployment)};
      const provider = ${JSON.stringify(provider)};
      for (const prod of [false, true]) {
        const args = [provider, ...(prod ? ["--prod"] : []), "--", "--some-provider-flag", "value"];
        assert.equal(await deploy(args, async (command, directory) => {
          assert.deepEqual(command.slice(1), ["x", provider === "cloudflare" ? "wrangler" : provider === "netlify" ? "netlify-cli" : "vercel", "deploy", ...(prod && provider !== "cloudflare" ? ["--prod"] : []), "--some-provider-flag", "value"]);
          assert.equal(directory, process.cwd() + "/.discord0/" + provider);
          return { exitCode: 0, output: ${JSON.stringify(output)} };
        }), 0);
        assert.equal(await deploy(args, async () => ({ exitCode: 0, output: "Deploy complete." })), 0);
        assert.equal(await deploy([provider, "--prod", "--dry-run"], async () => { throw new Error("Dry run invoked provider"); }), 0);
      }
    `,
    );
    const result = Bun.spawnSync(
      [process.execPath, "--no-env-file", "verify.ts"],
      { cwd, stdout: "pipe", stderr: "pipe" },
    );
    expect(result.exitCode, result.stderr.toString()).toBe(0);
    const stdout = result.stdout.toString();
    expect(
      stdout.match(/Interactions endpoint: https:\/\/[^\s]+\/interactions/g),
    ).toHaveLength(2);
    expect(stdout.match(/Could not find a deployment URL/g)).toHaveLength(2);
    expect(stdout).toContain(deploymentHint(provider));
    expect(stdout).toContain(
      `bun x ${provider === "cloudflare" ? "wrangler" : provider === "netlify" ? "netlify-cli" : "vercel"} deploy${provider === "cloudflare" ? "" : " --prod"}`,
    );
  },
);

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

test("build failures do not invoke a deployment or overwrite a previous bundle", async () => {
  const cwd = await project();
  const built = await buildDeployment("cloudflare", "src/index.ts", cwd);
  const previous = await readFile(join(built.directory, "worker.mjs"), "utf8");
  await writeFile(join(cwd, "src/index.ts"), "export const app = ;");
  await expect(
    buildDeployment("cloudflare", "src/index.ts", cwd),
  ).rejects.toThrow("Deployment build failed");
  expect(await readFile(join(built.directory, "worker.mjs"), "utf8")).toBe(
    previous,
  );
  await expect(
    buildDeployment("cloudflare", ".discord0/cloudflare/worker.mjs", cwd),
  ).rejects.toThrow("outside .discord0");
});
