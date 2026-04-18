import type { AnyCommandDefinition, RegisteredCommand } from "./types";
import { REST } from "./rest";
import {
  InteractionRouter,
  type CommandInteractionContext,
} from "./interactions";
import { SlashCommand, type CommandOptionsShape, type InferOptions } from "./commands";
import { serve, type ServerOptions } from "./server";

export interface ClientOptions {
  token: string;
  applicationId: string;
}

export class Client {
  readonly rest: REST;
  readonly applicationId: string;
  readonly router: InteractionRouter;

  readonly #commands = new Map<string, SlashCommand<string, CommandOptionsShape>>();

  constructor(options: ClientOptions) {
    this.applicationId = options.applicationId;
    this.rest = new REST(options.token);
    this.router = new InteractionRouter(this.rest, this.applicationId);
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

  syncGlobalCommands(): Promise<RegisteredCommand[]> {
    const payload = [...this.#commands.values()].map((command) =>
      command.toJSON(),
    ) as AnyCommandDefinition[];
    return this.rest.bulkOverwriteGlobalCommands(this.applicationId, payload);
  }

  startServer(options: ServerOptions): void {
    serve(this.router, options);
  }
}

export type { InferOptions };
