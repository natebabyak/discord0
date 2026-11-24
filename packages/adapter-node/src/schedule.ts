import type { TaskApplication, TaskData } from "discord0";

type Field = Set<number> | "any";

const ranges = [
  [0, 59],
  [0, 23],
  [1, 31],
  [1, 12],
  [0, 6],
] as const;

/** Expands one field of a cron expression `app.task()` already validated. */
function expand(value: string, [min, max]: readonly [number, number]): Field {
  if (value === "*") return "any";
  const values = new Set<number>();
  for (const item of value.split(",")) {
    const [range, step = "1"] = item.split("/");
    const [from, to] =
      range === "*"
        ? [min, max]
        : range!.includes("-")
          ? range!.split("-").map(Number)
          : // `5/15` runs from 5 to the end of the range.
            [Number(range), item.includes("/") ? max : Number(range)];
    for (let n = from!; n <= to!; n += Number(step)) values.add(n);
  }
  return values;
}

const has = (field: Field, value: number) =>
  field === "any" || field.has(value);

interface Compiled {
  task: TaskData;
  fields: Field[];
  format: Intl.DateTimeFormat;
}

function compile(task: TaskData): Compiled {
  return {
    task,
    fields: task.expression
      .split(" ")
      .map((value, index) => expand(value, ranges[index]!)),
    format: new Intl.DateTimeFormat("en-US", {
      timeZone: task.timezone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      weekday: "short",
    }),
  };
}

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** The wall-clock minute in the task's zone, and whether its schedule matches. */
function check({ fields, format }: Compiled, date: Date) {
  const parts = Object.fromEntries(
    format.formatToParts(date).map((part) => [part.type, part.value]),
  );
  const [minute, hour, dayOfMonth, month, dayOfWeek] = fields as [
    Field,
    Field,
    Field,
    Field,
    Field,
  ];
  const day = Number(parts.day);
  const weekday = weekdays.indexOf(parts.weekday!);
  // As in POSIX cron, two restricted day fields match when either does.
  const days =
    dayOfMonth !== "any" && dayOfWeek !== "any"
      ? has(dayOfMonth, day) || has(dayOfWeek, weekday)
      : has(dayOfMonth, day) && has(dayOfWeek, weekday);
  return {
    key: `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`,
    due:
      has(minute, Number(parts.minute)) &&
      has(hour, Number(parts.hour)) &&
      has(month, Number(parts.month)) &&
      days,
  };
}

/**
 * Returns every task in `tasks` whose cron expression and IANA time zone match
 * the wall-clock minute containing `date`.
 *
 * @see [Node.js scheduled tasks](https://discord0.babyak.dev/adapters/node/#scheduled-tasks)
 */
export function dueTasks(tasks: readonly TaskData[], date: Date): TaskData[] {
  return tasks
    .map(compile)
    .flatMap((compiled) => (check(compiled, date).due ? [compiled.task] : []));
}

/**
 * Handle returned by {@link scheduleTasks} to stop scheduling new runs and
 * wait for in-flight task runs to settle on shutdown.
 *
 * @see [Node.js scheduled tasks](https://discord0.babyak.dev/adapters/node/#scheduled-tasks)
 */
export interface TaskScheduler {
  /** Stop scheduling new runs. */
  stop(): void;
  /** Resolves once every run in progress has finished. */
  idle(): Promise<void>;
}

/**
 * Options for {@link scheduleTasks} (custom error reporting and clock/timer
 * overrides for tests).
 *
 * @see [Node.js scheduled tasks](https://discord0.babyak.dev/adapters/node/#scheduled-tasks)
 */
export interface ScheduleOptions {
  /** Reports failed runs (default: `console.error`). */
  onError?: (error: unknown, task: TaskData) => void;
  /** For tests: the clock and timer the scheduler uses. */
  now?: () => number;
  setTimeout?: (run: () => void, ms: number) => { unref?(): unknown };
  clearTimeout?: (timer: never) => void;
}

/**
 * Runs an app's `app.task()` schedules in-process on Node.js, honoring each
 * task's IANA time zone. Run this in only one replica when scaling horizontally.
 *
 * @example
 * ```ts
 * import { scheduleTasks } from "@discord0/adapter-node";
 * import app from "./index";
 *
 * const scheduler = scheduleTasks(app);
 * ```
 *
 * @see [Node.js scheduled tasks](https://discord0.babyak.dev/adapters/node/#scheduled-tasks)
 */
export function scheduleTasks(
  app: TaskApplication,
  {
    onError = (error, task) =>
      console.error(`Scheduled task ${task.name} failed:`, error),
    now = Date.now,
    setTimeout: schedule = setTimeout,
    clearTimeout: cancel = clearTimeout as (timer: never) => void,
  }: ScheduleOptions = {},
): TaskScheduler {
  const compiled = app.tasks.map(compile);
  const running = new Map<string, Promise<void>>();
  const lastRun = new Map<string, string>();
  let timer: ReturnType<typeof schedule> | undefined;
  let stopped = false;
  const tick = () => {
    if (stopped) return;
    const date = new Date(Math.floor(now() / 60_000) * 60_000);
    for (const entry of compiled) {
      const { name } = entry.task;
      const { key, due } = check(entry, date);
      if (!due || lastRun.get(name) === key || running.has(name)) continue;
      lastRun.set(name, key);
      const run = Promise.resolve()
        .then(() => app.runTask(name, { scheduledTime: date }))
        .catch((error: unknown) => onError(error, entry.task))
        .finally(() => running.delete(name));
      running.set(name, run);
    }
    arm();
  };
  const arm = () => {
    // Wake just after the next minute starts.
    const wait = 60_000 - (now() % 60_000) + 10;
    timer = schedule(tick, wait);
    // The schedule alone shouldn't keep the process alive.
    timer.unref?.();
  };
  if (compiled.length) arm();
  return {
    stop() {
      stopped = true;
      if (timer) cancel(timer as never);
    },
    async idle() {
      while (running.size) await Promise.all(running.values());
    },
  };
}
