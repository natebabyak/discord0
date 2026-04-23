import type { AnyCommandDefinition, RegisteredCommand } from "./types";
import { REST } from "./rest";
import {
  InteractionRouter,
  type CommandInteractionContext,
} from "./interactions";
import { SlashCommand, type CommandOptionsShape, type InferOptions } from "./commands";
import { serve, type ServerOptions } from "./server";
import {
  type AnyCommandModule,
  type CommandInput,
  type CommandExportsShape,
  normalizeCommandModules,
} from "./registry";
import { pathToFileURL } from "node:url";
import { readdir } from "node:fs/promises";
import { extname, isAbsolute, join, resolve } from "node:path";

export interface ClientOptions {
  token?: string;
  applicationId?: string;
  publicKey?: string;
  commandSources?: string | string[];
  commandSet?: Iterable<CommandInput>;
  syncMode?: "diff" | "overwrite";
  guildId?: string;
  server?: Omit<ServerOptions, "publicKey">;
}

export interface SyncCommandsOptions {
  guildId?: string;
  mode?: "diff" | "overwrite";
}

export interface LoginOptions {
  commandSources?: string | string[];
  commandSet?: Iterable<CommandInput>;
  sync?: boolean;
  syncMode?: "diff" | "overwrite";
  guildId?: string;
  startServer?: boolean;
  publicKey?: string;
  server?: Omit<ServerOptions, "publicKey">;
}

export class Client {
  readonly rest: REST;
  readonly applicationId: string;
  readonly router: InteractionRouter;
  readonly #options: ClientOptions;

  readonly #commands = new Map<string, SlashCommand<string, CommandOptionsShape>>();

  constructor(options: ClientOptions = {}) {
    const token = options.token ?? process.env.DISCORD_TOKEN;
    const applicationId =
      options.applicationId ?? process.env.DISCORD_APPLICATION_ID;
    if (!token) {
      throw new Error(
        "Missing DISCORD_TOKEN. Pass token to Client() or set DISCORD_TOKEN.",
      );
    }
    if (!applicationId) {
      throw new Error(
        "Missing DISCORD_APPLICATION_ID. Pass applicationId to Client() or set DISCORD_APPLICATION_ID.",
      );
    }

    this.#options = options;
    this.applicationId = applicationId;
    this.rest = new REST(token);
    this.router = new InteractionRouter(this.rest, this.applicationId);
  }

  async login(options: LoginOptions = {}): Promise<void> {
    await this.#autoloadCommands(options);

    if (options.sync ?? true) {
      await this.syncCommands({
        mode: options.syncMode ?? this.#options.syncMode ?? "diff",
        guildId: options.guildId ?? this.#options.guildId,
      });
    }

    if (options.startServer ?? true) {
      const publicKey =
        options.publicKey ??
        this.#options.publicKey ??
        process.env.DISCORD_PUBLIC_KEY;
      if (!publicKey) {
        throw new Error(
          "Missing DISCORD_PUBLIC_KEY. Pass publicKey in login() or Client() options, or set DISCORD_PUBLIC_KEY.",
        );
      }
      this.startServer({
        publicKey,
        ...this.#options.server,
        ...options.server,
      });
    }
  }

  command<const TOptions extends CommandOptionsShape>(
    command: SlashCommand<string, TOptions>,
    handler: (
      ctx: CommandInteractionContext<TOptions>,
    ) => Promise<void> | void,
  ): this {
    this.#commands.set(command.name, command as SlashCommand<string, CommandOptionsShape>);
    this.router.command(command, handler);
    return this;
  }

  register(module: AnyCommandModule): this {
    this.command(module.command, module.run);
    return this;
  }

  registerCommand<const TOptions extends CommandOptionsShape>(
    command: SlashCommand<string, TOptions>,
  ): this {
    const handler = command.getHandler();
    if (!handler) {
      throw new Error(
        `Command "${command.name}" is missing a handler. Use .handle(...) before registering.`,
      );
    }
    this.command(
      command,
      handler as (ctx: CommandInteractionContext<TOptions>) => Promise<void> | void,
    );
    for (const component of command.getComponentHandlers()) {
      this.router.component(component.prefix, component.handler);
    }
    return this;
  }

  registerInput(input: CommandInput): this {
    if ("command" in input && "run" in input) {
      return this.register(input);
    }
    return this.registerCommand(input);
  }

  registerMany(inputs: Iterable<CommandInput>): this {
    for (const input of inputs) this.registerInput(input);
    return this;
  }

  async loadCommandsFromFile(filePath: string): Promise<CommandInput[]> {
    const absolutePath = this.#resolvePath(filePath);
    const imported = (await import(pathToFileURL(absolutePath).href)) as CommandExportsShape;
    const modules = [
      ...normalizeCommandModules(imported.default, absolutePath),
      ...normalizeCommandModules(imported.commands, absolutePath),
    ];

    this.registerMany(modules);
    return modules;
  }

  async loadCommandsFromDirectory(directoryPath: string): Promise<CommandInput[]> {
    const absolutePath = this.#resolvePath(directoryPath);
    const commandFiles = await this.#collectCommandFiles(absolutePath);
    const loaded: CommandInput[] = [];

    for (const commandFile of commandFiles) {
      const modules = await this.loadCommandsFromFile(commandFile);
      loaded.push(...modules);
    }

    return loaded;
  }

  async syncCommands(options: SyncCommandsOptions = {}): Promise<RegisteredCommand[]> {
    const { guildId, mode = "diff" } = options;
    const payload = [...this.#commands.values()].map((command) =>
      command.toJSON(),
    ) as AnyCommandDefinition[];

    if (mode === "overwrite") {
      if (guildId) {
        return this.rest.bulkOverwriteGuildCommands(
          this.applicationId,
          guildId,
          payload,
        );
      }
      return this.rest.bulkOverwriteGlobalCommands(this.applicationId, payload);
    }

    const remote = guildId
      ? await this.rest.getGuildCommands(this.applicationId, guildId)
      : await this.rest.getGlobalCommands(this.applicationId);
    const remoteByName = new Map(remote.map((command) => [command.name, command]));
    const payloadByName = new Map(payload.map((command) => [command.name, command]));

    for (const localCommand of payload) {
      const remoteCommand = remoteByName.get(localCommand.name);
      if (!remoteCommand) {
        if (guildId) {
          await this.rest.createGuildCommand(this.applicationId, guildId, localCommand);
        } else {
          await this.rest.createGlobalCommand(this.applicationId, localCommand);
        }
        continue;
      }

      if (this.#isCommandDifferent(localCommand, remoteCommand)) {
        if (guildId) {
          await this.rest.editGuildCommand(
            this.applicationId,
            guildId,
            remoteCommand.id,
            localCommand,
          );
        } else {
          await this.rest.editGlobalCommand(
            this.applicationId,
            remoteCommand.id,
            localCommand,
          );
        }
      }
    }

    for (const remoteCommand of remote) {
      if (payloadByName.has(remoteCommand.name)) continue;

      if (guildId) {
        await this.rest.deleteGuildCommand(
          this.applicationId,
          guildId,
          remoteCommand.id,
        );
      } else {
        await this.rest.deleteGlobalCommand(this.applicationId, remoteCommand.id);
      }
    }

    return guildId
      ? this.rest.getGuildCommands(this.applicationId, guildId)
      : this.rest.getGlobalCommands(this.applicationId);
  }

  syncGlobalCommands(): Promise<RegisteredCommand[]> {
    return this.syncCommands({ mode: "overwrite" });
  }

  startServer(options: ServerOptions): void {
    serve(this.router, options);
  }

  async #autoloadCommands(options: LoginOptions): Promise<void> {
    const commandSet = options.commandSet ?? this.#options.commandSet;
    if (commandSet) {
      this.registerMany(commandSet);
      return;
    }

    const sources = this.#normalizeSources(
      options.commandSources ?? this.#options.commandSources,
    );
    if (sources.length > 0) {
      await this.#loadFromSources(sources);
      return;
    }

    await this.#loadFromSources([
      "./commands.ts",
      "./src/commands.ts",
      "./commands",
      "./src/commands",
    ]);
  }

  #normalizeSources(value?: string | string[]): string[] {
    if (!value) return [];
    return Array.isArray(value) ? value : [value];
  }

  async #loadFromSources(sources: string[]): Promise<void> {
    for (const source of sources) {
      const absolute = this.#resolvePath(source);
      const stat = await this.#tryStat(absolute);
      if (!stat) continue;

      if (stat.isDirectory()) {
        await this.loadCommandsFromDirectory(absolute);
      } else if (stat.isFile()) {
        await this.loadCommandsFromFile(absolute);
      }
      return;
    }
  }

  async #tryStat(path: string) {
    try {
      const fs = await import("node:fs/promises");
      return fs.stat(path);
    } catch {
      return null;
    }
  }

  #resolvePath(value: string): string {
    return isAbsolute(value) ? value : resolve(process.cwd(), value);
  }

  async #collectCommandFiles(directoryPath: string): Promise<string[]> {
    const entries = await readdir(directoryPath, { withFileTypes: true });
    const commandFiles: string[] = [];

    for (const entry of entries) {
      const absolute = join(directoryPath, entry.name);
      if (entry.isDirectory()) {
        const nested = await this.#collectCommandFiles(absolute);
        commandFiles.push(...nested);
        continue;
      }

      if (!entry.isFile()) continue;
      if (![".ts", ".js", ".mts", ".mjs"].includes(extname(entry.name))) continue;
      if (entry.name.endsWith(".d.ts")) continue;
      commandFiles.push(absolute);
    }

    return commandFiles;
  }

  #isCommandDifferent(
    local: AnyCommandDefinition,
    remote: RegisteredCommand,
  ): boolean {
    const localComparable = this.#sortedJson(local);
    const remoteComparable = this.#sortedJson({
      ...remote,
      id: undefined,
      application_id: undefined,
      guild_id: undefined,
      version: undefined,
    });

    return localComparable !== remoteComparable;
  }

  #sortedJson(value: unknown): string {
    if (Array.isArray(value)) {
      return `[${value.map((item) => this.#sortedJson(item)).join(",")}]`;
    }
    if (value && typeof value === "object") {
      const entries = Object.entries(value as Record<string, unknown>)
        .filter(([, item]) => item !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => `"${key}":${this.#sortedJson(item)}`);
      return `{${entries.join(",")}}`;
    }
    return JSON.stringify(value);
  }
}

export type { InferOptions };
