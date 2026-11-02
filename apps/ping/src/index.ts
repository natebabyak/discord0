import { createInteractionHandler } from "discord0";
import { createApp } from "./app";

export interface Env {
  PUBLIC_KEY: string;
  BOT_TOKEN?: string;
}

export interface ExecutionContext {
  waitUntil(completion: Promise<void>): void;
}

// Adapt this entry point to your host's invocation API.
export default {
  fetch(request: Request, env: Env, execution: ExecutionContext) {
    const app = createApp(env.BOT_TOKEN);
    return createInteractionHandler(app.router, {
      publicKey: env.PUBLIC_KEY,
      waitUntil: completion => execution.waitUntil(completion),
    })(request);
  },
};
