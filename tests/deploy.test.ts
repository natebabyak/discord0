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

import { buildDeployment, parseDeployArgs, type Provider } from "../bin/deploy";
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
    providerArgs: ["--prod"],
  });
  for (const args of [[], ["aws"], ["vercel", "a", "b"], ["netlify", "--prod"]])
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
      return 7;
    });
  `,
  );
  const deployed = Bun.spawnSync(
    [process.execPath, "--no-env-file", "verify.ts"],
    { cwd, stdout: "pipe", stderr: "pipe" },
  );
  expect(deployed.exitCode, deployed.stderr.toString()).toBe(7);
});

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
