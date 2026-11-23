# Command options

A single `/roll` slash command with typed required and optional options.

## Features shown

- **Typed `c.options`** inferred from the command definition (`Integer`,
  `String`, `Boolean`).
- **Option bounds** (`min_value` and `max_value`).
- **Conditional ephemeral replies** with `c.replyEphemeral()`.

## Run the tests

```sh
bun test
```
