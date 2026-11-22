/**
 * Test helpers for discord0 apps: build interaction payloads, send them
 * through `app.fetch` or `app.dispatch`, and record what the app sent back,
 * with no Discord and no network. They return plain data, so any test runner
 * and assertion library works.
 *
 * Import them only from tests: `discord0/testing` is a separate entry point,
 * so production bundles leave it out.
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
