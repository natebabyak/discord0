import type { TaskContext } from "./context";

type Awaitable<T> = T | Promise<T>;

/**
 * Schedule configuration passed to `app.task(config, handler)`.
 *
 * @example
 * ```ts
 * import type { TaskConfig } from "discord0";
 *
 * const standup: TaskConfig = {
 *   name: "standup",
 *   expression: "0 9 * * 1-5",
 *   timezone: "America/Toronto",
 * };
 * app.task(standup, (c) => c.send(channelId, "Standup!"));
 * ```
 *
 * @see [Scheduled tasks](https://discord0.babyak.dev/guides/scheduled-tasks/)
 */
export interface TaskConfig {
  /**
   * Name used to run the task, such as `daily-reminder`: 1 to 64 lowercase
   * letters, digits, hyphens, and underscores, starting with a letter or digit.
   */
  name: string;
  /**
   * Five-field cron expression, such as `"0 9 * * 1-5"`. Fields take numbers,
   * `*`, lists, ranges, and steps. Day names, nicknames such as `@daily`, and
   * `L`, `W`, `#`, and `?` throw `INVALID_CRON`. Days of the week run from 0
   * (Sunday) to 6.
   */
  expression: string;
  /**
   * IANA time zone the expression is read in (default: `UTC`). Cloudflare,
   * Vercel, and Netlify schedule in UTC only, so deploying there rejects others.
   */
  timezone?: string;
}

/**
 * Registered task schedule exposed on `app.tasks` and read by `discord0 deploy`.
 *
 * @see [Scheduled tasks](https://discord0.babyak.dev/guides/scheduled-tasks/)
 */
export interface TaskData {
  /** The task's name. */
  readonly name: string;
  /** The cron expression with single spaces between fields. */
  readonly expression: string;
  /** The IANA time zone the expression is read in, such as `UTC`. */
  readonly timezone: string;
}

/**
 * Handler passed to `app.task()`. Return values are ignored. Throwing or
 * rejecting fails the run, and `app.runTask()` rejects with the error.
 *
 * @see [Scheduled tasks](https://discord0.babyak.dev/guides/scheduled-tasks/)
 */
export type TaskHandler = (c: TaskContext) => Awaitable<unknown>;

/**
 * Options passed to `app.runTask(name, options)` to override `c.scheduledTime`.
 *
 * @see [Running a task yourself](https://discord0.babyak.dev/guides/scheduled-tasks/#running-a-task-yourself)
 */
export interface RunTaskOptions {
  /** When the host scheduled this run (default: now). */
  scheduledTime?: Date;
}

/**
 * Structural interface adapters use to inspect and run an app's scheduled tasks
 * (satisfied by `Discord`).
 *
 * @see [How each host runs tasks](https://discord0.babyak.dev/guides/scheduled-tasks/#how-each-host-runs-tasks)
 */
export interface TaskApplication {
  readonly tasks: readonly TaskData[];
  runTask(name: string, options?: RunTaskOptions): Promise<void>;
}
