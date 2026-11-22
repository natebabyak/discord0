# Support desk (sub-apps, Components v2, modals, autocomplete, context menus)

A small support-desk bot split across feature files to show how a discord0 app
grows beyond a single file.

## Features shown

- **Sub-apps and nested subcommand groups** (`app.route`):
  - [`src/features/tickets.ts`](src/features/tickets.ts) mounts under `/ticket`
    (`/ticket open`) and mounts an inner `notes` sub-app as a subcommand group
    (`/ticket note add`, `/ticket note list`).
  - [`src/features/quick-actions.ts`](src/features/quick-actions.ts) mounts
    without a prefix (`app.route(quickActions)`) to add **user** and **message**
    context menu commands.
- **Autocomplete** on a sub-app (`tickets.autocomplete("open", ...)`).
- **Components v2** layouts in [`src/ui.ts`](src/ui.ts) using
  `createComponentMessage`, `createContainer`, `createSection`,
  `createTextDisplay`, `createSeparator`, `createStringSelect`, and
  `createButton`.
- **Parameterized custom IDs** via `createCustomId("ticket-claim:{id}")` and
  inline templates like `"ticket-status:{id}"`.
- **Modals** opened from a button (`c.showModal(createModal(...))`) that update
  the original ticket card in place (`c.update(...)`) and confirm privately
  (`c.followUp(...)`).
- **Custom fallback replies and lifecycle hooks** (`messages`, `beforeHandle`,
  `afterHandle`, `onError`) in [`src/index.ts`](src/index.ts).

## Run the tests

```sh
bun test
```
