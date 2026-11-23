# Deferred reply

A `/summarize` command that defers immediately so async work can finish after
Discord's 3-second interaction window.

## Features shown

- **Deferring a reply** with `await c.defer()` before slow async work.
- **Updating the deferred reply** with `c.editReply()`.
- **Sending an extra message** with `c.followUp()`.

## Run the tests

```sh
bun test
```
