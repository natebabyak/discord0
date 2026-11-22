---
title: discord0.config.ts
description: Set the entry point, adapter, test server, and command sync in one file.
sidebar:
  label: Configuration
  order: 1
---

`discord0.config.ts` in the project root holds the settings the CLI uses.
Flags you pass on the command line override it. `init` writes one for the
adapter you chose:

```ts title="discord0.config.ts"
import adapter from "@discord0/adapter-cloudflare";
import { defineConfig } from "discord0";

export default defineConfig({
  entry: "src/index.ts",
  adapter: adapter(),
  // Your test server. `discord0 dev` syncs commands to it on start and on change.
  guild: process.env.DISCORD_GUILD_ID,
  sync: {
    // dev: false, // never sync from `discord0 dev`
    deploy: "global", // after `discord0 deploy`: "global", "guild", or false
  },
});
```

The CLI loads `.env` before it reads the config, so values from `.env` are
available through `process.env`. It also accepts `discord0.config.mts`,
`discord0.config.js`, and `discord0.config.mjs`.

## Options

| Option        | Default                     | Description                                                                                                                     |
| ------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `entry`       | `"src/index.ts"`            | The module that default-exports the app. A path passed to `dev`, `sync`, or `deploy` overrides it.                              |
| `adapter`     | none                        | What `deploy` builds for, such as `adapter()` from `@discord0/adapter-vercel`. An adapter name passed to `deploy` overrides it. |
| `guild`       | none                        | Your test server's ID. An empty or unset value counts as no server.                                                             |
| `sync.dev`    | `"guild"` if `guild` is set | `"guild"` syncs to `guild` when `dev` starts and when commands change. `false` never syncs from `dev`.                          |
| `sync.deploy` | `"global"`                  | Where `deploy` syncs after a successful upload: `"global"`, `"guild"`, or `false`.                                              |

Any other key is an error, so a typo fails loudly instead of being ignored.
