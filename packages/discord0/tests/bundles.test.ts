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

  test("core subpath imports retain mandatory rate limiting", async () => {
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

  test("subpath task imports omit every interaction transport", async () => {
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

  test("command subpath imports can omit filesystem loading and syncing", async () => {
    const code = await bundle("commands");
    for (const marker of [
      "node:fs",
      "Discord did not return the current application",
      "InteractionDispatcher",
      "Gateway handshake",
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
