import type {
  AnyCommandDefinition,
  AnyInteraction,
  RegisteredCommand,
} from "./types";
import { REST } from "./rest";
import {
  InteractionRouter,
  type CommandInteractionContext,
} from "./interactions";
import {
  SlashCommand,
  type CommandOptionsShape,
  type InferOptions,
} from "./commands";
import { serve, type RunningServer, type ServerOptions } from "./server";
import {
  type AnyCommandModule,
  type CommandInput,
  type CommandExportsShape,
  normalizeCommandModules,
} from "./registry";
import { pathToFileURL } from "node:url";
import { readdir } from "node:fs/promises";
import { extname, isAbsolute, join, relative, resolve } from "node:path";

export type CommandSource = string | RegExp;

/**
 * Constructor options for {@link Client}.
 */
export interface ClientOptions {
  token?: string;
  applicationId?: string;
  publicKey?: string;
  commands?: CommandSource | CommandSource[];
  /** @deprecated Use `commands` instead. */
  commandSources?: CommandSource | CommandSource[];
  commandSet?: Iterable<CommandInput>;
  syncMode?: "diff" | "overwrite";
  guildId?: string;
  server?: Omit<ServerOptions, "publicKey">;
  startGateway?: boolean;
}

/**
 * Options for command synchronization operations.
 */
export interface SyncCommandsOptions {
  guildId?: string;
  mode?: "diff" | "overwrite";
}

/**
 * Runtime options accepted by {@link Client.login}.
 */
export interface LoginOptions {
  commands?: CommandSource | CommandSource[];
  /** @deprecated Use `commands` instead. */
  commandSources?: CommandSource | CommandSource[];
  commandSet?: Iterable<CommandInput>;
  sync?: boolean;
  syncMode?: "diff" | "overwrite";
  guildId?: string;
  startServer?: boolean;
  startGateway?: boolean;
  publicKey?: string;
  server?: Omit<ServerOptions, "publicKey">;
}

/**
 * High-level Discord client that loads commands, syncs definitions, and routes interactions.
 */
export class Client {
  readonly rest: REST;
  readonly applicationId: string;
  readonly router: InteractionRouter;
  readonly #options: ClientOptions;
  readonly #token: string;
  #gatewaySocket?: WebSocket;
  #heartbeatTimer?: ReturnType<typeof setInterval>;
  #gatewaySequence: number | null = null;
  #httpServer?: RunningServer;
  #shutdownHooksRegistered = false;
  #signalHandlers: { sigint: () => void; sigterm: () => void } | null = null;

  readonly #commands = new Map<
    string,
    SlashCommand<string, CommandOptionsShape>
  >();

  /**
   * Creates a new client using explicit options or environment defaults.
   */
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
    this.#token = token;
    this.applicationId = applicationId;
    this.rest = new REST(token);
    this.router = new InteractionRouter(this.rest, this.applicationId);
  }

  /**
   * Loads commands, optionally syncs them, and starts gateway/server runtimes.
   */
  async login(options: LoginOptions = {}): Promise<void> {
    await this.#autoloadCommands(options);
    const shouldStartGateway =
      options.startGateway ?? this.#options.startGateway ?? true;
    const shouldStartServer = options.startServer ?? !shouldStartGateway;

    if (options.sync ?? true) {
      await this.syncCommands({
        mode: options.syncMode ?? this.#options.syncMode ?? "diff",
        guildId: options.guildId ?? this.#options.guildId,
      });
    }

    if (shouldStartGateway) {
      await this.#startGatewaySession();
    }

    if (shouldStartServer) {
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

    this.#registerShutdownHooks();
  }

  /**
   * Opens and manages the Discord Gateway session for READY + interaction dispatch.
   */
  async #startGatewaySession(): Promise<void> {
    if (
      this.#gatewaySocket &&
      this.#gatewaySocket.readyState <= WebSocket.OPEN
    ) {
      return;
    }

    const gateway = await fetch("https://discord.com/api/v10/gateway/bot", {
      headers: {
        Authorization: `Bot ${this.#token}`,
      },
    });

    if (!gateway.ok) {
      throw new Error(`Failed to fetch gateway info (HTTP ${gateway.status})`);
    }

    const gatewayInfo = (await gateway.json()) as { url?: string };
    const gatewayUrl = gatewayInfo.url;
    if (!gatewayUrl) throw new Error("Gateway response did not include a URL.");

    const ws = new WebSocket(`${gatewayUrl}?v=10&encoding=json`);
    this.#gatewaySocket = ws;
    this.#gatewaySequence = null;

    ws.addEventListener("message", (event) => {
      if (typeof event.data !== "string") return;

      const packet = JSON.parse(event.data) as {
        op: number;
        t?: string;
        s?: number | null;
        d?: unknown;
      };

      if (packet.s !== null && packet.s !== undefined) {
        this.#gatewaySequence = packet.s;
      }

      if (packet.op === 10) {
        const hello = packet.d as { heartbeat_interval?: number };
        const heartbeatInterval = hello.heartbeat_interval;
        if (!heartbeatInterval) return;

        this.#startHeartbeat(heartbeatInterval);
        ws.send(
          JSON.stringify({
            op: 2,
            d: {
              token: this.#token,
              intents: 0,
              properties: {
                $os: process.platform,
                $browser: "discord.ts",
                $device: "discord.ts",
              },
              presence: {
                status: "online",
                since: null,
                afk: false,
                activities: [],
              },
            },
          }),
        );
        return;
      }

      if (packet.op === 11) return;

      if (packet.op === 0 && packet.t === "READY") {
        const ready = packet.d as {
          user?: { username?: string; discriminator?: string };
        };
        const username = ready.user?.username ?? "unknown";
        const discriminator = ready.user?.discriminator;
        const tag =
          discriminator && discriminator !== "0"
            ? `${username}#${discriminator}`
            : username;
        console.log(`Logged in as ${tag}`);
        return;
      }

      if (packet.op === 0 && packet.t === "INTERACTION_CREATE") {
        this.router.handle(packet.d as AnyInteraction).catch((error) => {
          console.error("Unhandled gateway interaction error:", error);
        });
      }
    });

    ws.addEventListener("close", () => {
      if (this.#heartbeatTimer) clearInterval(this.#heartbeatTimer);
      this.#heartbeatTimer = undefined;
      this.#gatewaySocket = undefined;
    });
  }

  #startHeartbeat(intervalMs: number): void {
    if (!this.#gatewaySocket) return;
    if (this.#heartbeatTimer) clearInterval(this.#heartbeatTimer);

    const sendHeartbeat = () => {
      if (
        !this.#gatewaySocket ||
        this.#gatewaySocket.readyState !== WebSocket.OPEN
      ) {
        return;
      }
      this.#gatewaySocket.send(
        JSON.stringify({ op: 1, d: this.#gatewaySequence }),
      );
    };

    sendHeartbeat();
    this.#heartbeatTimer = setInterval(sendHeartbeat, intervalMs);
  }

  /**
   * Registers a command and its typed handler.
   */
  command<const TOptions extends CommandOptionsShape>(
    command: SlashCommand<string, TOptions>,
    handler: (ctx: CommandInteractionContext<TOptions>) => Promise<void> | void,
  ): this {
    this.#commands.set(
      command.name,
      command as SlashCommand<string, CommandOptionsShape>,
    );
    this.router.command(command, handler);
    return this;
  }

  /**
   * Registers a `{ command, run }` module.
   */
  register(module: AnyCommandModule): this {
    this.command(module.command, module.run);
    return this;
  }

  /**
   * Registers a `SlashCommand` that already has `.handle(...)` configured.
   */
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
      handler as (
        ctx: CommandInteractionContext<TOptions>,
      ) => Promise<void> | void,
    );
    for (const component of command.getComponentHandlers()) {
      this.router.component(component.prefix, component.handler);
    }
    return this;
  }

  /**
   * Registers either a module or `SlashCommand` input.
   */
  registerInput(input: CommandInput): this {
    if ("command" in input && "run" in input) {
      return this.register(input);
    }
    return this.registerCommand(input);
  }

  /**
   * Registers many command inputs in sequence.
   */
  registerMany(inputs: Iterable<CommandInput>): this {
    for (const input of inputs) this.registerInput(input);
    return this;
  }

  /**
   * Dynamically imports commands from a module file and registers them.
   */
  async loadCommandsFromFile(filePath: string): Promise<CommandInput[]> {
    const absolutePath = this.#resolvePath(filePath);
    const imported = (await import(
      pathToFileURL(absolutePath).href
    )) as CommandExportsShape;
    const modules = [
      ...normalizeCommandModules(imported.default, absolutePath),
      ...normalizeCommandModules(imported.commands, absolutePath),
    ];

    this.registerMany(modules);
    return modules;
  }

  /**
   * Recursively loads and registers command files from a directory.
   */
  async loadCommandsFromDirectory(
    directoryPath: string,
  ): Promise<CommandInput[]> {
    const absolutePath = this.#resolvePath(directoryPath);
    const commandFiles = await this.#collectCommandFiles(absolutePath);
    const loaded: CommandInput[] = [];

    for (const commandFile of commandFiles) {
      const modules = await this.loadCommandsFromFile(commandFile);
      loaded.push(...modules);
    }

    return loaded;
  }

  /**
   * Synchronizes local command definitions with Discord.
   */
  async syncCommands(
    options: SyncCommandsOptions = {},
  ): Promise<RegisteredCommand[]> {
    const { guildId, mode = "diff" } = options;
    const payload = [...this.#commands.values()].map((command) =>
      command.toJSON(),
    ) as AnyCommandDefinition[];

    if (mode === "overwrite") {
      if (guildId) {
        await this.rest.bulkOverwriteGuildCommands(
          this.applicationId,
          guildId,
          payload,
        );
        const payloadByName = new Map(
          payload.map((command) => [command.name, command]),
        );
        await this.#pruneDuplicateGlobalCommands(payloadByName);
        return this.rest.getGuildCommands(this.applicationId, guildId);
      }
      return this.rest.bulkOverwriteGlobalCommands(this.applicationId, payload);
    }

    const remote = guildId
      ? await this.rest.getGuildCommands(this.applicationId, guildId)
      : await this.rest.getGlobalCommands(this.applicationId);
    const remoteByName = new Map(
      remote.map((command) => [command.name, command]),
    );
    const payloadByName = new Map(
      payload.map((command) => [command.name, command]),
    );

    for (const localCommand of payload) {
      const remoteCommand = remoteByName.get(localCommand.name);
      if (!remoteCommand) {
        if (guildId) {
          await this.rest.createGuildCommand(
            this.applicationId,
            guildId,
            localCommand,
          );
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
        await this.rest.deleteGlobalCommand(
          this.applicationId,
          remoteCommand.id,
        );
      }
    }

    if (guildId) {
      await this.#pruneDuplicateGlobalCommands(payloadByName);
    }

    return guildId
      ? this.rest.getGuildCommands(this.applicationId, guildId)
      : this.rest.getGlobalCommands(this.applicationId);
  }

  /**
   * Overwrites all global commands with the current local set.
   */
  syncGlobalCommands(): Promise<RegisteredCommand[]> {
    return this.syncCommands({ mode: "overwrite" });
  }

  /**
   * Starts the interactions HTTP server.
   */
  startServer(options: ServerOptions): void {
    this.#httpServer = serve(this.router, options);
  }

  /**
   * Gracefully shuts down gateway, heartbeat, and HTTP server resources.
   */
  async shutdown(): Promise<void> {
    if (this.#heartbeatTimer) clearInterval(this.#heartbeatTimer);
    this.#heartbeatTimer = undefined;

    if (
      this.#gatewaySocket &&
      (this.#gatewaySocket.readyState === WebSocket.OPEN ||
        this.#gatewaySocket.readyState === WebSocket.CONNECTING)
    ) {
      this.#gatewaySocket.close(1000, "Client shutdown");
    }
    this.#gatewaySocket = undefined;

    if (this.#httpServer) {
      this.#httpServer.stop(true);
      this.#httpServer = undefined;
    }

    this.#gatewaySequence = null;
    this.#unregisterShutdownHooks();
  }

  async #autoloadCommands(options: LoginOptions): Promise<void> {
    const commandSet = options.commandSet ?? this.#options.commandSet;
    if (commandSet) {
      this.registerMany(commandSet);
      return;
    }

    const sources = this.#normalizeSources(
      options.commands ??
        options.commandSources ??
        this.#options.commands ??
        this.#options.commandSources,
    );
    if (sources.length > 0) {
      await this.#loadFromSources(sources);
      return;
    }

    await this.#loadFromSources([
      "src/commands/*.ts",
      "src/commands.ts",
      "src/index.ts",
    ]);
  }

  #normalizeSources(value?: CommandSource | CommandSource[]): CommandSource[] {
    if (!value) return [];
    return Array.isArray(value) ? value : [value];
  }

  async #loadFromSources(sources: CommandSource[]): Promise<void> {
    const loadedFiles = new Set<string>();
    for (const source of sources) {
      if (source instanceof RegExp || this.#looksLikePattern(source)) {
        const pattern = this.#toSourceRegExp(source);
        const matches = await this.#collectMatchingFiles(pattern);
        for (const match of matches) {
          if (loadedFiles.has(match)) continue;
          await this.loadCommandsFromFile(match);
          loadedFiles.add(match);
        }
        continue;
      }

      const absolute = this.#resolvePath(source);
      const stat = await this.#tryStat(absolute);
      if (!stat) continue;

      if (stat.isDirectory()) {
        const files = await this.#collectCommandFiles(absolute);
        for (const file of files) {
          if (loadedFiles.has(file)) continue;
          await this.loadCommandsFromFile(file);
          loadedFiles.add(file);
        }
        continue;
      }

      if (stat.isFile()) {
        if (loadedFiles.has(absolute)) continue;
        await this.loadCommandsFromFile(absolute);
        loadedFiles.add(absolute);
      }
    }
  }

  async #tryStat(path: string) {
    try {
      const fs = await import("node:fs/promises");
      return await fs.stat(path);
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
      if (![".ts", ".js", ".mts", ".mjs"].includes(extname(entry.name)))
        continue;
      if (entry.name.endsWith(".d.ts")) continue;
      commandFiles.push(absolute);
    }

    return commandFiles;
  }

  #looksLikePattern(source: string): boolean {
    return (
      source.includes("*") ||
      source.startsWith("regex:") ||
      /^\/.*\/[gimsuy]*$/.test(source)
    );
  }

  #toSourceRegExp(source: CommandSource): RegExp {
    if (source instanceof RegExp) return source;
    if (source.startsWith("regex:")) {
      return new RegExp(source.slice("regex:".length));
    }
    const literalMatch = source.match(/^\/(.+)\/([gimsuy]*)$/);
    if (literalMatch) {
      return new RegExp(literalMatch[1]!, literalMatch[2]);
    }
    return this.#globToRegExp(source);
  }

  #globToRegExp(glob: string): RegExp {
    const escaped = glob
      .replace(/[.+^${}()|[\]\\]/g, "\\$&")
      .replace(/\*\*/g, "__DOUBLE_STAR__")
      .replace(/\*/g, "[^/]*")
      .replace(/__DOUBLE_STAR__/g, ".*")
      .replace(/\?/g, ".");
    return new RegExp(`^${escaped}$`);
  }

  async #collectMatchingFiles(pattern: RegExp): Promise<string[]> {
    const root = resolve(process.cwd());
    const files = await this.#collectCommandFiles(root);
    const stablePattern = pattern.flags.includes("g")
      ? new RegExp(pattern.source, pattern.flags.replace("g", ""))
      : pattern;
    return files.filter((file) => {
      const absolutePath = file.split("\\").join("/");
      const relativePath = relative(root, file).split("\\").join("/");
      return (
        stablePattern.test(relativePath) || stablePattern.test(absolutePath)
      );
    });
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

  async #pruneDuplicateGlobalCommands(
    guildPayloadByName: Map<string, AnyCommandDefinition>,
  ): Promise<void> {
    const globalCommands = await this.rest.getGlobalCommands(
      this.applicationId,
    );
    for (const globalCommand of globalCommands) {
      if (!guildPayloadByName.has(globalCommand.name)) continue;
      await this.rest.deleteGlobalCommand(this.applicationId, globalCommand.id);
    }
  }

  #registerShutdownHooks(): void {
    if (this.#shutdownHooksRegistered) return;

    const handleSignal = () => {
      this.shutdown()
        .then(() => process.exit(0))
        .catch((error) => {
          console.error("Shutdown failed:", error);
          process.exit(1);
        });
    };

    const sigint = () => handleSignal();
    const sigterm = () => handleSignal();
    process.on("SIGINT", sigint);
    process.on("SIGTERM", sigterm);
    this.#signalHandlers = { sigint, sigterm };
    this.#shutdownHooksRegistered = true;
  }

  #unregisterShutdownHooks(): void {
    if (!this.#shutdownHooksRegistered || !this.#signalHandlers) return;
    process.off("SIGINT", this.#signalHandlers.sigint);
    process.off("SIGTERM", this.#signalHandlers.sigterm);
    this.#signalHandlers = null;
    this.#shutdownHooksRegistered = false;
  }
}

export type { InferOptions };
