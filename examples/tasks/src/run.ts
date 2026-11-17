// Invoke from your host's scheduler: bun run task <name> [json-input]
import { createTasksApp } from ".";

const [name, json] = process.argv.slice(2);
if (!name) {
  console.error("Usage: bun run task <name> [json-input]");
  process.exit(1);
}

const app = createTasksApp();
const input =
  json === undefined
    ? { channelId: process.env.DISCORD_CHANNEL_ID }
    : JSON.parse(json);

await app.runTask(name, input);
console.log(`Ran task ${name}`);
