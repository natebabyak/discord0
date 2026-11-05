import { describe, expect, test } from "bun:test";
import { fileURLToPath } from "node:url";

async function bundle(
  name: string,
  rootImports = true,
  minify = false,
): Promise<string> {
  const result = await Bun.build({
    entrypoints: [
      fileURLToPath(new URL(`./bundle-fixtures/${name}.ts`, import.meta.url)),
    ],
    target: "browser",
    // Identifier allocation can vary with traversal order; compare retained code.
    minify: minify
      ? { syntax: true, whitespace: true, identifiers: false }
      : false,
    plugins: rootImports
      ? [
          {
            name: "root-imports",
            setup(build) {
              // Keep the subpath fixtures as a baseline for the same root imports.
              build.onLoad(
                { filter: /bundle-fixtures[/\\].*\.ts$/ },
                async ({ path }) => ({
                  contents: (await Bun.file(path).text()).replace(
                    /from "discord0\/[^"]+"/g,
                    'from "discord0"',
                  ),
                  loader: "ts",
                }),
              );
            },
          },
        ]
      : [],
  });
  if (!result.success)
    throw new AggregateError(result.logs, `Failed to bundle ${name}`);
  const output = result.outputs[0];
  if (!output) throw new Error(`No bundle produced for ${name}`);
  return output.text();
}

describe("optional feature bundles", () => {
  for (const name of ["rest", "commands", "sync", "tasks"]) {
    test(`${name} root imports have no bundle size overhead`, async () => {
      const root = await bundle(name, true, true);
      const subpath = await bundle(name, false, true);
      expect(root.length).toBeLessThanOrEqual(subpath.length);
    });
  }

  test("root imports include core REST and omit optional implementations", async () => {
    const code = await bundle("core");
    expect(code).toContain("Discord REST requests");
    expect(code).toContain("Invalid rate limit options");
    for (const marker of [
      "Gateway handshake",
      "Unknown task",
      "Invalid signature",
      "node:fs",
      "CommandInteractionContext",
    ])
      expect(code).not.toContain(marker);
    expect(code).toContain("Duplicate feature");
  });

  test("root REST imports retain mandatory rate limiting", async () => {
    const code = await bundle("rest");
    expect(code).toContain("Discord REST requests");
    expect(code).toContain("Invalid rate limit options");
    for (const marker of [
      "Gateway handshake",
      "Unknown task",
      "Invalid signature",
      "node:fs",
      "CommandInteractionContext",
    ])
      expect(code).not.toContain(marker);
  });

  test("HTTP commands omit filesystem loading, sync, Gateway, tasks, and other handlers", async () => {
    const code = await bundle("http");
    expect(code).toContain("Invalid signature");
    expect(code).toContain("CommandInteractionContext");
    expect(code).toContain("AutocompleteContext");
    for (const marker of [
      "node:fs",
      "Gateway handshake",
      "Unknown task",
      "ComponentInteractionContext",
      "ModalInteractionContext",
      "Bun.serve",
      "bulk-replace",
      "Discord did not return the current application",
    ])
      expect(code).not.toContain(marker);
  });

  test("root task imports omit every interaction transport", async () => {
    const code = await bundle("tasks");
    expect(code).toContain("Unknown task");
    for (const marker of [
      "Gateway handshake",
      "Invalid signature",
      "InteractionDispatcher",
      "CommandInteractionContext",
      "node:fs",
    ])
      expect(code).not.toContain(marker);
  });

  test("standalone command syncing omits routing, filesystem loading, and transports", async () => {
    const code = await bundle("sync");
    expect(code).toContain("/commands");
    for (const marker of [
      "InteractionDispatcher",
      "CommandInteractionContext",
      "AutocompleteContext",
      "Invalid signature",
      "Gateway handshake",
      "node:fs",
    ])
      expect(code).not.toContain(marker);
  });

  test("root command imports can omit filesystem loading and syncing", async () => {
    const code = await bundle("commands");
    for (const marker of [
      "node:fs",
      "Discord did not return the current application",
      "InteractionDispatcher",
      "Gateway handshake",
    ])
      expect(code).not.toContain(marker);
  });

  test("modal-only routing leaves the other handler implementations out", async () => {
    const code = await bundle("modals");
    expect(code).toContain("ModalInteractionContext");
    for (const marker of [
      "CommandInteractionContext",
      "ComponentInteractionContext",
      "AutocompleteContext",
      "Invalid signature",
      "Gateway handshake",
      "Unknown task",
      "node:fs",
    ])
      expect(code).not.toContain(marker);
  });
});
