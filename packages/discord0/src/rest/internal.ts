import type { APIInteraction } from "discord-api-types/v10";

import type { DiscordREST } from "./types";

/**
 * Where an app keeps its REST client. The package doesn't export it: the CLI
 * reads it to sync commands, and tests set it as an option to stub the network.
 * `Symbol.for` lets the CLI find it on an app built from another copy of the package.
 */
export const restKey: unique symbol = Symbol.for("discord0.rest");

/** `new Discord()` options with an injected client, for tests. */
export interface InternalDiscordOptions {
  [restKey]?: DiscordREST;
}

/**
 * Where `discord0/testing` attaches to an app that's already built: a fake
 * REST client, a test public key, and a tap on reported handler errors.
 */
export const testingKey: unique symbol = Symbol.for("discord0.testing");

export interface TestingOverrides {
  rest: DiscordREST;
  /** Ed25519 public key in hex that signed test requests verify against. */
  publicKey: string;
  /** Sees every error the app reports, alongside `onError`. */
  report(error: unknown, interaction: APIInteraction): void;
}

/** What the testing helpers need to know about the app. */
export interface TestingInfo {
  /** The interactions endpoint path. */
  path: string;
}
