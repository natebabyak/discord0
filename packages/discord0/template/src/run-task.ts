import { app } from "./app";

const name = process.argv[2];
if (!name) throw new Error("Usage: bun run task <name>");
await app.runTask(name);
