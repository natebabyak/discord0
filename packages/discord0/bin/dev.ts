import { pathToFileURL } from "node:url";

import { syncCommands } from "../src/commands/sync-commands";
import type { CommandData } from "../src/commands/types";
import { appMarker } from "../src/deploy";
import { Discord0Error, errorMessage } from "../src/errors";
import type { EventsData } from "../src/events/types";
import { restKey } from "../src/rest/internal";
import type { DiscordREST } from "../src/rest/types";
import type { TaskData } from "../src/tasks/types";
import type { WebhookData } from "../src/webhooks/types";
import { startQuickTunnel, tunnelHint } from "./tunnel";

interface App {
  fetch(
    request: Request,
    execution: { waitUntil(promise: Promise<void>): void },
  ): Response | Promise<Response>;
  interactionsPath?: string;
  commands?: CommandData[];
  tasks?: TaskData[];
  webhooks?: WebhookData[];
  events?: EventsData;
  runTask?(name: string): Promise<void>;
  rest?: DiscordREST;
  [restKey]?: DiscordREST;
}

async function load(entry: string): Promise<App> {
  const module = await import(pathToFileURL(entry).href);
  const app = module.default;
  if (!app || typeof app.fetch !== "function")
    throw new Discord0Error(
      "INVALID_ENTRY",
      `${entry} must \`export default app\`, where app = new Discord(), but its default export is ${app === undefined ? "missing" : typeof app}`,
    );
  return app;
}

async function sync(app: App, guildId: string | undefined) {
  const rest = app.rest ?? app[restKey];
  const { commands } = app;
  if (!Array.isArray(commands) || !rest)
    throw new Discord0Error(
      "INVALID_ENTRY",
      "The exported app has no commands to sync",
    );
  const registered = await syncCommands(rest, commands, {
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
    `Discord interactions listening at ${new URL(app.interactionsPath ?? "/interactions", server.url)}`,
  );
  for (const webhook of app.webhooks ?? [])
    console.log(`Webhook listening at ${new URL(webhook.path, server.url)}`);
  if (app.events)
    console.log(
      `Webhook events listening at ${new URL(app.events.path, server.url)}`,
    );
  return server;
}

// `bun --hot` keeps globalThis across reloads; resync only when commands change.
const state = globalThis as {
  discord0LastSync?: string;
  discord0Tunnel?: { stop: () => void };
  discord0TunnelHinted?: boolean;
};

if (import.meta.main) {
  const [command, entry, projectDirectory, ...rest] = process.argv.slice(2);
  const tunnel = rest.includes("--tunnel");
  const guildId = rest.find((argument) => argument !== "--tunnel");
  if (!entry) throw new Error("Pass the bot entry point");
  if (projectDirectory) process.chdir(projectDirectory);
  const app = await load(entry);
  if (command === "dev") {
    const server = serve(app);
    if (tunnel) {
      // Start once across hot reloads; a new tunnel URL each reload would be noisy.
      if (!state.discord0Tunnel) {
        const started = await startQuickTunnel(server.url, {
          interactionsPath: app.interactionsPath,
        });
        if (started) {
          state.discord0Tunnel = started;
          process.once("exit", () => {
            state.discord0Tunnel?.stop();
            state.discord0Tunnel = undefined;
          });
        }
      }
    } else if (!state.discord0TunnelHinted) {
      state.discord0TunnelHinted = true;
      console.log(tunnelHint());
    }
    if (guildId) {
      const commands = JSON.stringify(app.commands ?? []);
      if (commands !== state.discord0LastSync) {
        try {
          await sync(app, guildId);
          state.discord0LastSync = commands;
        } catch (error) {
          console.error(errorMessage(error));
        }
      }
    }
  } else if (command === "sync") {
    await sync(app, guildId || undefined);
  } else if (command === "app") {
    const {
      interactionsPath = "/interactions",
      tasks = [],
      webhooks = [],
      events = null,
    } = app;
    console.log(
      appMarker + JSON.stringify({ interactionsPath, tasks, webhooks, events }),
    );
  } else if (command === "task") {
    // The fourth argument is the task name here.
    const name = guildId;
    if (!app.runTask || !app.tasks?.some((task) => task.name === name)) {
      console.error(
        new Discord0Error(
          "UNKNOWN_TASK",
          `The exported app has no task named ${name}`,
          {
            fix: `Use one of the app's tasks: ${app.tasks?.map((task) => task.name).join(", ") || "none yet; register one with app.task()"}.`,
          },
        ).message,
      );
      process.exit(1);
    }
    await app.runTask(name!);
    console.log(`Ran task ${name}.`);
  } else {
    throw new Error("Expected dev, sync, app, or task");
  }
}
