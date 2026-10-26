import type {
  AnyCommandDefinition,
  RegisteredCommand,
  RESTError,
} from "./types";

const API_BASE = "https://discord.com/api/v10";

/**
 * Error thrown when Discord returns a non-2xx API response.
 */
export class DiscordAPIError extends Error {
  constructor(
    public readonly code: number,
    message: string,
    public readonly errors?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "DiscordAPIError";
  }
}

/**
 * Minimal Discord REST client for commands and interaction webhooks.
 */
export class REST {
  readonly #token: string;

  /**
   * Creates a REST client bound to a bot token.
   */
  constructor(token: string) {
    this.#token = token;
  }

  async #request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: {
        Authorization: `Bot ${this.#token}`,
        "Content-Type": "application/json",
        "User-Agent": "DiscordBot (minimal-wrapper, 1.0.0)",
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    if (res.status === 204) return undefined as T;

    const json = await res.json();

    if (!res.ok) {
      const err = json as RESTError;
      throw new DiscordAPIError(err.code, err.message, err.errors);
    }

    return json as T;
  }

  /** Performs an authenticated GET request against Discord's REST API. */
  get<T>(path: string) {
    return this.#request<T>("GET", path);
  }

  /** Performs an authenticated POST request against Discord's REST API. */
  post<T>(path: string, body: unknown) {
    return this.#request<T>("POST", path, body);
  }

  /** Performs an authenticated PUT request against Discord's REST API. */
  put<T>(path: string, body: unknown) {
    return this.#request<T>("PUT", path, body);
  }

  /** Performs an authenticated PATCH request against Discord's REST API. */
  patch<T>(path: string, body: unknown) {
    return this.#request<T>("PATCH", path, body);
  }

  /** Performs an authenticated DELETE request against Discord's REST API. */
  delete(path: string) {
    return this.#request<void>("DELETE", path);
  }

  // ─── Application Commands ──────────────────────────────────────────────────

  /** Fetch all global application commands */
  getGlobalCommands(applicationId: string): Promise<RegisteredCommand[]> {
    return this.get(`/applications/${applicationId}/commands`);
  }

  /** Register (or overwrite) all global commands at once */
  bulkOverwriteGlobalCommands(
    applicationId: string,
    commands: AnyCommandDefinition[],
  ): Promise<RegisteredCommand[]> {
    return this.put(`/applications/${applicationId}/commands`, commands);
  }

  /** Create a single global command */
  createGlobalCommand(
    applicationId: string,
    command: AnyCommandDefinition,
  ): Promise<RegisteredCommand> {
    return this.post(`/applications/${applicationId}/commands`, command);
  }

  /** Edit a global command by id */
  editGlobalCommand(
    applicationId: string,
    commandId: string,
    command: Partial<AnyCommandDefinition>,
  ): Promise<RegisteredCommand> {
    return this.patch(
      `/applications/${applicationId}/commands/${commandId}`,
      command,
    );
  }

  /** Delete a global command */
  deleteGlobalCommand(applicationId: string, commandId: string): Promise<void> {
    return this.delete(`/applications/${applicationId}/commands/${commandId}`);
  }

  /** Fetch all guild-specific commands */
  getGuildCommands(
    applicationId: string,
    guildId: string,
  ): Promise<RegisteredCommand[]> {
    return this.get(
      `/applications/${applicationId}/guilds/${guildId}/commands`,
    );
  }

  /** Bulk overwrite guild-specific commands */
  bulkOverwriteGuildCommands(
    applicationId: string,
    guildId: string,
    commands: AnyCommandDefinition[],
  ): Promise<RegisteredCommand[]> {
    return this.put(
      `/applications/${applicationId}/guilds/${guildId}/commands`,
      commands,
    );
  }

  /** Create a guild-specific command */
  createGuildCommand(
    applicationId: string,
    guildId: string,
    command: AnyCommandDefinition,
  ): Promise<RegisteredCommand> {
    return this.post(
      `/applications/${applicationId}/guilds/${guildId}/commands`,
      command,
    );
  }

  /** Edit a guild-specific command */
  editGuildCommand(
    applicationId: string,
    guildId: string,
    commandId: string,
    command: Partial<AnyCommandDefinition>,
  ): Promise<RegisteredCommand> {
    return this.patch(
      `/applications/${applicationId}/guilds/${guildId}/commands/${commandId}`,
      command,
    );
  }

  /** Delete a guild-specific command */
  deleteGuildCommand(
    applicationId: string,
    guildId: string,
    commandId: string,
  ): Promise<void> {
    return this.delete(
      `/applications/${applicationId}/guilds/${guildId}/commands/${commandId}`,
    );
  }

  // ─── Interaction Responses ─────────────────────────────────────────────────

  /** Reply to an interaction. Called from your HTTP handler. */
  createInteractionResponse(
    interactionId: string,
    interactionToken: string,
    body: import("./types").InteractionResponse,
  ): Promise<void> {
    return this.post(
      `/interactions/${interactionId}/${interactionToken}/callback`,
      body,
    );
  }

  /** Edit the original deferred reply */
  editOriginalInteractionResponse(
    applicationId: string,
    interactionToken: string,
    body: import("./types").MessageResponseData,
  ): Promise<void> {
    return this.patch(
      `/webhooks/${applicationId}/${interactionToken}/messages/@original`,
      body,
    );
  }

  /** Delete the original reply */
  deleteOriginalInteractionResponse(
    applicationId: string,
    interactionToken: string,
  ): Promise<void> {
    return this.delete(
      `/webhooks/${applicationId}/${interactionToken}/messages/@original`,
    );
  }

  /** Send a followup message (after deferring) */
  createFollowupMessage(
    applicationId: string,
    interactionToken: string,
    body: import("./types").MessageResponseData,
  ): Promise<void> {
    return this.post(`/webhooks/${applicationId}/${interactionToken}`, body);
  }
}
