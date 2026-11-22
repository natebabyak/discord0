import { pathToFileURL } from "node:url";

import { syncCommands } from "../src/commands/sync-commands";
import type { CommandData } from "../src/commands/types";
import { restKey } from "../src/rest/internal";
import type { DiscordREST } from "../src/rest/types";

interface App {
  fetch(
    request: Request,
    execution: { waitUntil(promise: Promise<void>): void },
  ): Response | Promise<Response>;
  commands?: CommandData[];
  [restKey]?: DiscordREST;
}

async function load(entry: string): Promise<App> {
  const module = await import(pathToFileURL(entry).href);
  const app = module.default;
  if (!app || typeof app.fetch !== "function")
    throw new Error(
      "The entry point must `export default app`, where app = new Discord()",
    );
  return app;
}

async function sync(app: App, guildId: string | undefined) {
  const rest = app[restKey];
  if (!Array.isArray(app.commands) || !rest)
    throw new Error("The exported app has no commands to sync");
  const registered = await syncCommands(rest, app.commands, {
    applicationId: process.env.APPLICATION_ID || undefined,
    guildId,
  });
  console.log(
    `Synced ${registered?.length ?? 0} commands (${guildId ? `guild ${guildId}` : "global"}).`,
  );
}

export function serve(app: App) {
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: Number(process.env.PORT ?? 3000),
    fetch: (request) =>
      app.fetch(request, {
        waitUntil: (completion) => {
          void completion.catch(console.error);
        },
      }),
  });
  console.log(
    `Discord interactions listening at ${new URL("/interactions", server.url)}`,
  );
  return server;
}

// `bun --hot` keeps globalThis across reloads; resync only when commands change.
const state = globalThis as { discord0LastSync?: string };

if (import.meta.main) {
  const [command, entry, projectDirectory, guildId] = process.argv.slice(2);
  if (!entry) throw new Error("Pass the bot entry point");
  if (projectDirectory) process.chdir(projectDirectory);
  const app = await load(entry);
  if (command === "dev") {
    serve(app);
    if (guildId) {
      const commands = JSON.stringify(app.commands ?? []);
      if (commands !== state.discord0LastSync) {
        try {
          await sync(app, guildId);
          state.discord0LastSync = commands;
        } catch (error) {
          console.error(error instanceof Error ? error.message : error);
        }
      }
    }
  } else if (command === "sync") {
    await sync(app, guildId || undefined);
  } else {
    throw new Error("Expected dev or sync");
  }
}
