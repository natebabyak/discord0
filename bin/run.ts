import { pathToFileURL } from "node:url";

import { syncCommands } from "../src/commands/sync-commands";
import type { FetchApplication } from "../src/http/types";

export function serve(app: FetchApplication) {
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

if (import.meta.main) {
  const [command, entry, projectDirectory, guildId] = process.argv.slice(2);
  if (!entry) throw new Error("Pass the bot entry point");
  if (projectDirectory) process.chdir(projectDirectory);
  const module = await import(pathToFileURL(entry).href);
  const app = module.app;
  if (!app || typeof app.fetch !== "function")
    throw new Error(
      "The entry point must export app = createApp({ botToken, commands })",
    );
  if (command === "dev") {
    serve(app);
  } else if (command === "sync") {
    if (!Array.isArray(app.commands))
      throw new Error("The exported app must have registered commands");
    const registered = await syncCommands(app.rest, app.commands, {
      applicationId: process.env.APPLICATION_ID || undefined,
      guildId,
    });
    console.log(
      `Synced ${registered?.length ?? 0} commands (${guildId ? `guild ${guildId}` : "global"}).`,
    );
  } else {
    throw new Error("Expected dev or sync");
  }
}
