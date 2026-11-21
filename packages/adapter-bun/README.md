# @discord0/adapter-bun

Serve a [discord0](../discord0) app from a long-running Bun process on your own
server, VM, or container.

```sh
bun add @discord0/adapter-bun
```

```ts
import { serve } from "@discord0/adapter-bun";

import app from "./src/index";

await serve(app); // listens on $PORT, or 3000
```

Point your Discord app's Interactions Endpoint URL at
`https://<your host>/interactions`. Discord only calls HTTPS endpoints, so put a
TLS-terminating proxy or tunnel in front.

The process outlives each request, so `waitUntil` work, such as deferred
replies, just runs. Rejections are logged. On SIGINT or SIGTERM, `serve()` stops
accepting requests and waits for in-flight requests and `waitUntil` work, then
exits with the signal's usual code. A second signal exits immediately.

`serve(app, options)` accepts:

| Option     | Default                 | Meaning                                                |
| ---------- | ----------------------- | ------------------------------------------------------ |
| `port`     | `$PORT`, or `3000`      | `0` picks a free port                                  |
| `hostname` | every interface         | Such as `127.0.0.1` behind a local proxy               |
| `signals`  | `["SIGINT", "SIGTERM"]` | `false` leaves signals to you; call `close()` yourself |

It resolves to `{ server, url, close }`, where `close()` does the same
graceful drain.

To own `Bun.serve` yourself, use the handler directly. `idle()` resolves once
`waitUntil` work has settled:

```ts
import { bun } from "@discord0/adapter-bun";

const handler = bun(app);
const server = Bun.serve({ port: 8080, fetch: handler.fetch });
// later: await server.stop(); await handler.idle();
```

`export default bun(app)` in a file run with `bun` also serves it, with no
graceful shutdown.

`discord0 deploy` has no `bun` target, because you start the process yourself.
Sync commands with `discord0 sync`, which registers them globally by default.
`discord0 sync --scope guild` uses your test server, and `discord0 dev` still
syncs to it as you edit.
