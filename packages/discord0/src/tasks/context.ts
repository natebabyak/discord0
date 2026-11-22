import type { components } from "../generated/discord-api";
import type { DiscordREST } from "../rest/types";
import type { TaskData } from "./types";

export type CreateMessageData = components["schemas"]["MessageCreateRequest"];

/** What a task handler receives: the schedule that fired and a few Discord actions. */
export class TaskContext {
  readonly #rest: DiscordREST;

  constructor(
    readonly task: TaskData,
    /** When the host scheduled this run, or when `runTask` was called. */
    readonly scheduledTime: Date,
    rest: DiscordREST,
  ) {
    this.#rest = rest;
  }

  /** Posts a message to a channel as the bot, and returns it. */
  async send(channelId: string, data: string | CreateMessageData) {
    const result = await this.#rest.POST("/channels/{channel_id}/messages", {
      params: { path: { channel_id: channelId } },
      body: typeof data === "string" ? { content: data } : data,
    });
    return result.data;
  }
}
