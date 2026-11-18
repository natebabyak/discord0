# Changelog

All notable changes to Discord0 are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - Unreleased

### Added

- Externally invoked tasks are a supported feature. Define a task with
  `createTask({ expression, timezone })`, optionally validate its input with
  `.validator(schema)` (Standard Schema v1), and select it with
  `tasksFeature({ tasks })`. The client gains `runTask`, `registerTask`, and a
  `tasks` registry snapshot. `createTask` and `Task` are also exported from
  `discord0/tasks`.
  - The five-field cron expression and timezone (default `UTC`) are metadata
    for your host's scheduler. Discord0 starts no timers.
  - Without a validator, only undefined input is accepted. Validation and
    handler errors propagate to the caller of `runTask`.
  - Use durable storage for deduplication when your host can retry invocations.
- A runnable [Tasks example](examples/tasks/README.md).
- Custom ID templates route a family of component or modal IDs with one
  registration. `createCustomId("approve:{itemId}")` builds IDs with
  `.id({ itemId })` and is passed to `app.component` or `app.modal`, whose
  handlers read typed values from `ctx.params`.
  - Exact IDs take precedence. Duplicate or overlapping templates are rejected
    when registered.
  - Built IDs are checked against the 100-character custom ID limit.
