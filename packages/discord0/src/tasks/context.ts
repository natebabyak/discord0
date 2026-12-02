import { createMessage, type CreateMessageData } from "../rest/messages";
import type { DiscordREST, RESTSource } from "../rest/types";
import type { TaskData } from "./types";

export type { CreateMessageData } from "../rest/messages";

/**
 * Context passed to `app.task()` handlers when a cron schedule fires or
 * `app.runTask()` runs the task. Provides `c.task`, `c.scheduledTime`, and
 * `c.send()` to post to Discord channels.
 *
 * @example
 * ```ts
 * app.task("standup", "0 13 * * 1-5", (c) =>
 *   c.send(process.env.CHANNEL_ID!, `Standup (${c.scheduledTime.toISOString()})`),
 * );
 * ```
 *
 * @see [Scheduled tasks](https://discord0.babyak.dev/guides/scheduled-tasks/#the-task-context)
 */
export class TaskContext {
  readonly #rest: RESTSource;

  constructor(
    /** The task being run: its name, expression, and time zone. */
    readonly task: TaskData,
    /**
     * When the host scheduled this run, or `options.scheduledTime` passed to
     * `app.runTask()` (default: when `runTask` was called).
     */
    readonly scheduledTime: Date,
    rest: RESTSource,
  ) {
    this.#rest = rest;
  }

  /** The app's typed, rate-limited Discord REST client for this invocation. */
  get rest(): DiscordREST {
    return typeof this.#rest === "function" ? this.#rest() : this.#rest;
  }

  /** Posts a message to a channel as the bot, and returns it. */
  send(channelId: string, data: string | CreateMessageData) {
    return createMessage(this.rest, channelId, data);
  }
}
