import type { TaskContext } from "./context";

type Awaitable<T> = T | Promise<T>;

export interface TaskConfig {
  /** Name used to run the task, such as `daily-reminder`. */
  name: string;
  /** Five-field cron expression, such as `"0 9 * * 1-5"`. */
  expression: string;
  /**
   * IANA time zone the expression is read in (default: `UTC`). Cloudflare,
   * Vercel, and Netlify schedule in UTC only, so deploying there rejects others.
   */
  timezone?: string;
}

/** A registered task's schedule, as `discord0 deploy` reads it from `app.tasks`. */
export interface TaskData {
  readonly name: string;
  /** The cron expression with single spaces between fields. */
  readonly expression: string;
  readonly timezone: string;
}

/** The return value is ignored; a thrown error or rejection fails the run. */
export type TaskHandler = (c: TaskContext) => Awaitable<unknown>;

export interface RunTaskOptions {
  /** When the host scheduled this run (default: now). */
  scheduledTime?: Date;
}

/** What an adapter needs to run an app's tasks: a `Discord` app. */
export interface TaskApplication {
  readonly tasks: readonly TaskData[];
  runTask(name: string, options?: RunTaskOptions): Promise<void>;
}
