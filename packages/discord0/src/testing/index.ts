/**
 * Offline test helpers for discord0 apps: build interaction payloads, send them
 * through `app.fetch` or `app.dispatch`, and inspect replies, edits, follow-ups,
 * and REST calls with no Discord and no network.
 *
 * Import only from tests: `discord0/testing` is a separate entry point so
 * production bundles leave it out.
 *
 * @example
 * ```ts
 * import { createTestClient } from "discord0/testing";
 * import app from "./index";
 *
 * const client = createTestClient(app);
 * const result = await client.command("ping");
 * console.log(result.reply?.content); // "Pong!"
 * ```
 *
 * @see [Testing](https://discord0.babyak.dev/guides/testing/)
 * @packageDocumentation
 */
export {
  buildAutocomplete,
  buildCommand,
  buildComponent,
  buildModalSubmit,
  testIds,
  testMessage,
  type ComponentInit,
  type HasCommands,
  type InteractionInit,
  type ModalSubmitInit,
  type OptionValue,
} from "./build";
export {
  createTestClient,
  TestClient,
  type InteractionResult,
  type RESTCall,
  type RESTStub,
  type TaskResult,
  type TestClientOptions,
} from "./client";
export type { SignInit } from "./sign";
