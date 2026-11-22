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
