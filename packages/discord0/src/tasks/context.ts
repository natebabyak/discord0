import { createMessage, type CreateMessageData } from "../rest/messages";
import type { DiscordREST } from "../rest/types";
import type { TaskData } from "./types";

export type { CreateMessageData } from "../rest/messages";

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
  send(channelId: string, data: string | CreateMessageData) {
    return createMessage(this.#rest, channelId, data);
  }
}
