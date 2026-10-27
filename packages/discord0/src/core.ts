import { readdir, stat } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { createREST, type DiscordREST, type RESTOptions } from "./client";
import type { CommandDefinition } from "./commands/create-command";
import { Gateway, type GatewayOptions } from "./gateway";
import { InteractionRouter, type RouterOptions } from "./interactions";
import {
  createInteractionHandler,
  type RunningServer,
  serve,
  type ServerOptions,
} from "./server";
import type { TaskDefinition } from "./tasks/create-task";

export interface ClientOptions extends RESTOptions, RouterOptions {
  applicationId?: string;
  publicKey?: string;
  commands?: Iterable<CommandDefinition>;
  tasks?: Record<string, TaskDefinition>;
  server?: Omit<ServerOptions, "publicKey">;
  gateway?: GatewayOptions;
}

export interface LoginOptions {
  /** File, directory, or Bun glob containing createCommand exports. */
  commands?: string | readonly string[];
  sync?: boolean;
  guildId?: string;
  startServer?: boolean;
  startGateway?: boolean;
}

function isCommand(value: unknown): value is CommandDefinition {
  return (
    typeof value === "object" &&
    value !== null &&
    "kind" in value &&
    value.kind === "command" &&
    "execute" in value &&
    typeof value.execute === "function" &&
    "data" in value &&
    typeof value.data === "object" &&
    value.data !== null
  );
}

/** HTTP-first Discord client; command registration and tasks share one REST limiter. */
export class Client {
  readonly rest: DiscordREST;
  readonly router: InteractionRouter;
  readonly #options: ClientOptions;
  readonly #tasks = new Map<string, TaskDefinition>();
  readonly #loaded = new Set<string>();
  readonly #token: string | undefined;
  #applicationId: string | undefined;
  #server: RunningServer | undefined;
  #gateway: Gateway | undefined;
  #handler: ((request: Request) => Promise<Response>) | undefined;

  constructor(options: ClientOptions = {}) {
    this.#options = options;
    this.#applicationId =
      options.applicationId ??
      process.env.APPLICATION_ID ??
      process.env.DISCORD_APPLICATION_ID;
    const token =
      options.token ?? process.env.BOT_TOKEN ?? process.env.DISCORD_TOKEN;
    this.#token = token;
    this.rest = createREST({ ...options, token });
    this.router = new InteractionRouter(this.rest, options);
    for (const command of options.commands ?? []) this.register(command);
    for (const [name, task] of Object.entries(options.tasks ?? {}))
      this.registerTask(name, task);
  }

  register(command: CommandDefinition): this {
    this.router.command(command);
    return this;
  }
  registerTask(name: string, task: TaskDefinition): this {
    if (this.#tasks.has(name)) throw new Error(`Duplicate task: ${name}`);
    this.#tasks.set(name, task);
    return this;
  }
  get tasks(): ReadonlyMap<string, TaskDefinition> {
    return new Map(this.#tasks);
  }
  get applicationId(): string | undefined {
    return this.#applicationId;
  }

  async runTask(name: string, input?: unknown): Promise<void> {
    const task = this.#tasks.get(name);
    if (!task) throw new Error(`Unknown task: ${name}`);
    await task.execute(input, { rest: this.rest });
  }

  /** Import default/named command definitions, without invoking arbitrary exported functions. */
  async loadCommands(source: string): Promise<readonly CommandDefinition[]> {
    const files: string[] = [];
    if (/[*?{}\[\]]/.test(source)) {
      for await (const file of new Bun.Glob(source).scan({
        absolute: true,
        onlyFiles: true,
      }))
        files.push(file);
    } else {
      const walk = async (path: string): Promise<void> => {
        if ((await stat(path)).isFile()) {
          files.push(path);
          return;
        }
        for (const entry of await readdir(path, { withFileTypes: true })) {
          if (entry.name.startsWith(".") || entry.name === "node_modules")
            continue;
          if (entry.isDirectory() || entry.isFile())
            await walk(join(path, entry.name));
        }
      };
      await walk(resolve(source));
    }
    const loaded: CommandDefinition[] = [];
    for (const file of files.sort()) {
      if (
        !/\.(?:[cm]?[jt]s)$/.test(extname(file)) ||
        /\.(?:test|spec|d)\.[cm]?[jt]s$/.test(file)
      )
        continue;
      const absolute = resolve(file);
      if (this.#loaded.has(absolute)) continue;
      const module: Record<string, unknown> = await import(
        pathToFileURL(absolute).href
      );
      const exports = new Set<unknown>(
        Object.values(module).flatMap((value) =>
          Array.isArray(value) ? value : [value],
        ),
      );
      for (const value of exports)
        if (isCommand(value)) {
          this.register(value);
          loaded.push(value);
        }
      this.#loaded.add(absolute);
    }
    return loaded;
  }

  /** Explicit bulk sync; call on deployment, not for every interaction request. */
  async syncCommands(options: { guildId?: string } = {}) {
    if (!this.#applicationId) {
      const application = await this.rest.GET("/applications/@me");
      if (!application.data)
        throw new Error("Discord did not return the current application");
      this.#applicationId = application.data.id;
    }
    const body = this.router.commands.map((command) => command.data);
    const result = options.guildId
      ? await this.rest.PUT(
          "/applications/{application_id}/guilds/{guild_id}/commands",
          {
            params: {
              path: {
                application_id: this.#applicationId,
                guild_id: options.guildId,
              },
            },
            body,
          },
        )
      : await this.rest.PUT("/applications/{application_id}/commands", {
          params: { path: { application_id: this.#applicationId } },
          body,
        });
    return result.data;
  }

  async login(options: LoginOptions = {}): Promise<void> {
    const startGateway = options.startGateway ?? false;
    const startServer = options.startServer ?? !startGateway;
    if (startGateway && startServer)
      throw new Error("Choose either Gateway or HTTP interactions");
    const sources =
      typeof options.commands === "string"
        ? [options.commands]
        : (options.commands ?? []);
    for (const source of sources) await this.loadCommands(source);
    if (options.sync ?? true)
      await this.syncCommands({ guildId: options.guildId });
    if (startGateway) await this.startGateway();
    if (startServer) this.startServer();
  }

  /** Mount this method in a fetch-compatible host without opening a listening socket. */
  readonly fetch = (request: Request): Promise<Response> => {
    this.#handler ??= createInteractionHandler(
      this.router,
      this.#serverOptions(),
    );
    return this.#handler(request);
  };

  startServer(): RunningServer {
    if (this.#gateway)
      throw new Error("Gateway interactions are already active");
    this.#server ??= serve(this.router, this.#serverOptions());
    return this.#server;
  }

  async startGateway(): Promise<void> {
    if (this.#server) throw new Error("HTTP interactions are already active");
    if (!this.#token)
      throw new Error(
        "Pass token or set BOT_TOKEN before connecting to the Gateway",
      );
    this.#gateway ??= new Gateway(
      this.rest,
      this.router,
      this.#token,
      this.#options.gateway,
    );
    const gateway = this.#gateway;
    try {
      await gateway.connect();
    } catch (error) {
      await gateway.stop();
      if (this.#gateway === gateway) this.#gateway = undefined;
      throw error;
    }
  }

  async shutdown(): Promise<void> {
    await this.#gateway?.stop();
    this.#gateway = undefined;
    await this.#server?.stop(true);
    this.#server = undefined;
  }

  #serverOptions(): ServerOptions {
    const publicKey =
      this.#options.publicKey ??
      process.env.PUBLIC_KEY ??
      process.env.DISCORD_PUBLIC_KEY;
    if (!publicKey)
      throw new Error(
        "Pass publicKey or set PUBLIC_KEY before serving interactions",
      );
    return { ...this.#options.server, publicKey };
  }
}
