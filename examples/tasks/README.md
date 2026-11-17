# Tasks example

A `reminder` task that posts a message to a Discord channel when an external
scheduler invokes it. The task's cron expression (`0 9 * * 1-5`) and timezone
(`America/Toronto`) are metadata for your scheduler; Discord0 starts no timers.
The example uses the framework at the repository root through `file:../..`.
Use Bun 1.4.4, pinned in the repository's `.bun-version`. The minimum supported
Bun version is 1.4.4.

From the repository root:

```sh
bun install --frozen-lockfile
cd examples/tasks
bun install
cp .env.example .env
```

Fill in `DISCORD_BOT_TOKEN` and `DISCORD_CHANNEL_ID`, then run the task once:

```sh
bun run task reminder
# Or pass input as JSON:
bun run task reminder '{"channelId":"YOUR_CHANNEL_ID","content":"Hello"}'
```

`src/tasks.ts` defines the task with `createTask`, a Standard Schema validator,
and a handler that uses `ctx.rest`. `src/index.ts` selects it with
`tasksFeature`, and `src/run.ts` calls `app.runTask`. Point your host's
scheduler (system cron, a CI schedule, or a platform cron trigger) at
`bun run task reminder` on the task's schedule. Invalid input and REST failures
reject `runTask` and exit with a non-zero status. Use durable storage for
deduplication when your scheduler can retry invocations.

Run `bun run typecheck` and `bun run test` to check the example. The test uses a
stubbed `fetch` and does not contact Discord.
