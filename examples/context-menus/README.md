# Context menus

Right-click **User** and **Message** context menu commands.

## Features shown

- **User context menu** (`app.user`) reading the target user from
  `c.interaction.data.resolved.users`.
- **Message context menu** (`app.message`) reading the target message from
  `c.interaction.data.resolved.messages`.
- **Ephemeral replies** with `c.replyEphemeral()`.

## Run the tests

```sh
bun test
```
