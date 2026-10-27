import { describe, expect, test } from "bun:test";
import { fileURLToPath } from "node:url";

async function bundle(name: string): Promise<string> {
  const result = await Bun.build({
    entrypoints: [
      fileURLToPath(new URL(`./bundle-fixtures/${name}.ts`, import.meta.url)),
    ],
    target: "browser",
    minify: false,
  });
  if (!result.success)
    throw new AggregateError(result.logs, `Failed to bundle ${name}`);
  const output = result.outputs[0];
  if (!output) throw new Error(`No bundle produced for ${name}`);
  return output.text();
}

describe("optional feature bundles", () => {
  test("root imports produce a core bundle without optional implementations", async () => {
    const code = await bundle("core");
    for (const marker of [
      "Discord REST requests",
      "Invalid rate limit options",
      "Gateway handshake",
      "Unknown task",
      "Invalid signature",
      "node:fs",
      "CommandInteractionContext",
      "openapi-fetch",
    ])
      expect(code).not.toContain(marker);
    expect(code).toContain("Duplicate feature");
  });

  test("rate limiting enters the REST bundle only when selected", async () => {
    const bare = await bundle("rest");
    const limited = await bundle("rate-limits");
    expect(bare).toContain("Discord REST requests");
    expect(bare).not.toContain("Invalid rate limit options");
    expect(limited).toContain("Invalid rate limit options");
    expect(limited.length).toBeGreaterThan(bare.length);
    for (const code of [bare, limited])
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
    for (const marker of [
      "node:fs",
      "Gateway handshake",
      "Unknown task",
      "ComponentInteractionContext",
      "ModalInteractionContext",
      "AutocompleteContext",
      "Invalid rate limit options",
      "Bun.serve",
      "bulk-replace",
      "Discord did not return the current application",
    ])
      expect(code).not.toContain(marker);
  });

  test("subpath task imports omit every interaction transport", async () => {
    const code = await bundle("tasks");
    expect(code).toContain("Unknown task");
    for (const marker of [
      "Gateway handshake",
      "Invalid signature",
      "InteractionDispatcher",
      "CommandInteractionContext",
      "node:fs",
      "Invalid rate limit options",
    ])
      expect(code).not.toContain(marker);
  });

  test("Gateway selection omits HTTP, server, jobs, and command handling", async () => {
    const code = await bundle("gateway");
    expect(code).toContain("Gateway handshake");
    for (const marker of [
      "Invalid signature",
      "Bun.serve",
      "Unknown task",
      "node:fs",
      "CommandInteractionContext",
      "ModalInteractionContext",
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
