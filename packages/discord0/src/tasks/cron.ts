import { Discord0Error } from "../errors";
/** Field names and inclusive ranges of a five-field cron expression. */
const fields = [
  ["minute", 0, 59],
  ["hour", 0, 23],
  ["day of month", 1, 31],
  ["month", 1, 12],
  ["day of week", 0, 6],
] as const;

const part = /^(?:\*|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/;

/**
 * Checks a five-field cron expression and returns it with single spaces.
 *
 * Only the syntax every host shares is accepted: numbers, `*`, lists (`,`),
 * ranges (`-`), and steps (`/`). Names such as `MON`, nicknames such as
 * `@daily`, and `L`, `W`, `#`, and `?` are rejected, since some hosts lack them.
 * Days of the week run from 0 (Sunday) to 6.
 */
export function parseCron(expression: string): string {
  if (typeof expression !== "string")
    throw new Discord0Error(
      "INVALID_CRON",
      `A task schedule must be a cron expression string, but got ${typeof expression}`,
    );
  const values = expression.trim().split(/\s+/);
  if (values.length !== 5)
    throw new Discord0Error(
      "INVALID_CRON",
      `Tasks need a five-field cron expression (minute hour day-of-month month day-of-week), got "${expression}"`,
    );
  values.forEach((value, index) => {
    const [name, min, max] = fields[index]!;
    for (const item of value.split(",")) {
      const match = part.exec(item);
      const [, from, to, step] = match ?? [];
      const inRange = (n: string | undefined) =>
        n === undefined || (Number(n) >= min && Number(n) <= max);
      if (
        !match ||
        !inRange(from) ||
        !inRange(to) ||
        (to !== undefined && Number(to) < Number(from)) ||
        (step !== undefined && Number(step) < 1)
      )
        throw new Discord0Error(
          "INVALID_CRON",
          `Invalid ${name} "${item}" in cron expression "${expression}": use numbers ${min}-${max}, *, lists, ranges, and steps`,
        );
    }
  });
  return values.join(" ");
}

/** Throws unless `timezone` is an IANA time zone this runtime knows. */
export function checkTimezone(timezone: string): void {
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone });
  } catch {
    throw new Discord0Error(
      "INVALID_TIMEZONE",
      `Unknown time zone "${timezone}": use an IANA name such as "America/Toronto"`,
    );
  }
}
