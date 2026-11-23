import {
  type AppExecutionContext,
  applyHostDefaults,
  Discord0Error,
  type FetchApplication,
  type TaskApplication,
} from "discord0";

/** The `controller` Workers passes to `scheduled()` when a Cron Trigger fires. */
export interface ScheduledController {
  /** The trigger's cron expression, as written in `triggers.crons`. */
  cron: string;
  /** When the trigger was scheduled to fire, in milliseconds since the epoch. */
  scheduledTime: number;
}

/**
 * Worker cold starts are typically tens of milliseconds, so the global
 * 2000ms auto-defer default still fits Discord's 3s window.
 */
export const defaultAutoDeferAfterMs = 2000;

const normalize = (expression: string) =>
  expression.trim().split(/\s+/).join(" ");

function hasTasks(
  app: FetchApplication,
): app is FetchApplication & TaskApplication {
  const candidate = app as Partial<TaskApplication>;
  return (
    Array.isArray(candidate.tasks) && typeof candidate.runTask === "function"
  );
}

function prepare(app: FetchApplication) {
  applyHostDefaults(app, { autoDeferAfterMs: defaultAutoDeferAfterMs });
  return app;
}

/**
 * A module Worker. Pass a factory to build the app from explicit bindings;
 * it runs per request, so cache the app yourself to reuse in-memory rate
 * limits within one isolate (or pass `rateLimitStore` to share across many).
 *
 * `scheduled()` runs every `app.task()` whose expression matches the Cron
 * Trigger that fired, so tasks sharing a schedule share one trigger.
 */
export function cloudflare<Env = unknown>(
  application: FetchApplication | ((env: Env) => FetchApplication),
) {
  const build = (env: Env) =>
    prepare(typeof application === "function" ? application(env) : application);
  return {
    fetch(request: Request, env: Env, execution: AppExecutionContext) {
      return build(env).fetch(request, {
        waitUntil: (promise) => execution.waitUntil(promise),
      });
    },
    async scheduled(controller: ScheduledController, env: Env) {
      const app = build(env);
      const cron = normalize(controller.cron);
      if (!hasTasks(app))
        throw new Discord0Error(
          "NO_SCHEDULED_TASK",
          `A Cron Trigger "${cron}" fired, but the app has no scheduled tasks to run`,
        );
      const due = app.tasks.filter((task) => task.expression === cron);
      if (!due.length)
        throw new Discord0Error(
          "NO_SCHEDULED_TASK",
          `No scheduled task matches the Cron Trigger "${cron}"`,
          {
            fix: `Run discord0 deploy so the Cron Triggers match the app's tasks again (${app.tasks.map((task) => `${task.name}: ${task.expression}`).join(", ")}).`,
          },
        );
      const scheduledTime = new Date(controller.scheduledTime);
      // Run every matching task even if one fails, then report the failures.
      const results = await Promise.allSettled(
        due.map((task) => app.runTask(task.name, { scheduledTime })),
      );
      const errors = results.flatMap((result) =>
        result.status === "rejected" ? [result.reason] : [],
      );
      if (errors.length === 1) throw errors[0];
      if (errors.length)
        throw new AggregateError(
          errors,
          `${errors.length} scheduled tasks failed`,
        );
    },
  };
}

export { default } from "./adapter";
