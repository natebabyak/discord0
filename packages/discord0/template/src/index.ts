import { app } from "./app";

if (!process.env.PUBLIC_KEY && !process.env.DISCORD_PUBLIC_KEY) {
  throw new Error("Set PUBLIC_KEY in .env before starting the server.");
}

const server = app.startServer();
console.log(`Discord interactions: ${server.url}interactions`);

const shutdown = () => {
  void app.shutdown().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
};
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
