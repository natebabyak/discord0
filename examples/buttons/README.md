# Buttons

A stateless `/counter` message with `-1`, `+1`, and `Reset` buttons that update
the message in place.

## Features shown

- **Interactive buttons** with `createButton()` and `createActionRow()`.
- **Parameterized custom IDs** with `createCustomId("counter:{action}:{count}")`
  so state travels in the button ID with no database needed.
- **In-place updates** with `c.update()`.

## Run the tests

```sh
bun test
```
