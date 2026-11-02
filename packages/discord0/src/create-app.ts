import { createClient } from "./client/create-client";
import type { CommandDefinition } from "./commands/types";
import { commandsFeature } from "./features/commands-feature";
import { interactionsFeature } from "./features/interactions-feature";
import { createInteractionHandler } from "./http/create-interaction-handler";

export interface AppOptions {
  botToken?: string;
  commands: Iterable<CommandDefinition>;
  publicKey?: string;
}

export interface AppExecutionContext {
  waitUntil(completion: Promise<void>): void;
}

/** A command bot with a signed Fetch endpoint; importing it starts no server. */
export function createApp(options: AppOptions) {
  const client = createClient({
    rest: { token: options.botToken },
    features: {
      interactions: interactionsFeature(),
      commands: commandsFeature({ commands: options.commands }),
    },
  });
  return Object.assign(client, {
    fetch(request: Request, execution?: AppExecutionContext): Promise<Response> {
      const publicKey = options.publicKey ??
        globalThis.process?.env.DISCORD_PUBLIC_KEY ??
        globalThis.process?.env.PUBLIC_KEY;
      if (!publicKey)
        throw new Error("Pass publicKey to createApp or set DISCORD_PUBLIC_KEY before serving interactions");
      return createInteractionHandler(client.router, {
        publicKey,
        waitUntil: completion => {
          if (execution) execution.waitUntil(completion);
          else void completion.catch(console.error);
        },
      })(request);
    },
  });
}
