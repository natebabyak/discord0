# Sub-apps

Splitting commands into a separate file and mounting them as subcommands with
`app.route()`.

## Features shown

- **Feature sub-app** in [`src/math.ts`](src/math.ts) defining `add` and
  `multiply` commands.
- **Mounting as subcommands** with `app.route("math", "Basic arithmetic", math)`
  in [`src/index.ts`](src/index.ts) to expose `/math add` and `/math multiply`.

## Run the tests

```sh
bun test
```
