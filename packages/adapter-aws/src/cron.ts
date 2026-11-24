import { Discord0Error } from "discord0";
/**
 * Converts a standard five-field cron expression (days of the week `0-6`,
 * Sunday first) into AWS EventBridge Scheduler's six-field `cron(...)` format.
 *
 * @example
 * ```ts
 * import { toAwsCron } from "@discord0/adapter-aws";
 *
 * toAwsCron("0 13 * * 1-5"); // "0 13 ? * 2-6 *"
 * ```
 *
 * @see [AWS Lambda scheduled tasks](https://discord0.babyak.dev/adapters/aws/#scheduled-tasks)
 */
export function toAwsCron(expression: string): string {
  const [minute, hour, dayOfMonth, month, dayOfWeek, ...rest] = expression
    .trim()
    .split(/\s+/);
  if (!dayOfWeek || rest.length)
    throw new Discord0Error(
      "INVALID_CRON",
      `Expected a five-field cron expression: ${expression}`,
    );
  if (dayOfMonth !== "*" && dayOfWeek !== "*")
    throw new Discord0Error(
      "TASKS_UNSUPPORTED",
      `"${expression}" sets both a day of the month and a day of the week, which EventBridge cannot combine`,
      {
        fix: "Split it into two tasks, one per day field, or deploy with the node or bun adapter.",
      },
    );
  // Shift each day number by one; a step after `/` is a count, not a day.
  const weekdays = dayOfWeek
    .split(",")
    .map((item) => {
      const [range, step] = item.split("/");
      const shifted = range!.replace(/\d+/g, (day) => String(Number(day) + 1));
      return step === undefined ? shifted : `${shifted}/${step}`;
    })
    .join(",");
  return dayOfWeek === "*"
    ? `${minute} ${hour} ${dayOfMonth} ${month} ? *`
    : `${minute} ${hour} ? ${month} ${weekdays} *`;
}
