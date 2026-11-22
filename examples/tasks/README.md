# Scheduled tasks

Posts weekday standup reminders on a cron schedule and exposes a `/standup`
command to run the same task on demand.

## Features shown

- **Cron schedules** (`app.task("standup", "45 12 * * 1-5", ...)`), using
  `c.scheduledTime` and `c.send()`.
- **Manual triggers with deferral**: `/standup` defers privately
  (`c.defer(true)`) and calls `app.runTask("standup")`.
- **Testing tasks and commands** with `discord0/testing` (`client.runTask()` and
  `client.command()`).

## Run the tests

```sh
bun test
```
