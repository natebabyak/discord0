# @discord0/adapter-node

Serve a [discord0](../discord0) app from a long-running Node.js 22+ process on
your own server, VM, or container.

```sh
npm install @discord0/adapter-node
```

```ts
import { serve } from "@discord0/adapter-node";

import app from "./src/index";

await serve(app); // listens on $PORT, or 3000
```

discord0 ships TypeScript source, so bundle the entry point first (for example
with `bun build --target node`), or run it with a loader that transpiles
TypeScript in `node_modules`.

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

`node(app)` is a plain request listener, for your own `http.createServer`
or a route in an Express-style server. Mount it before any body parser,
because discord0 verifies the signature against the raw body. `idle()`
resolves once `waitUntil` work has settled:

```ts
import { createServer } from "node:http";

import { node } from "@discord0/adapter-node";

const handler = node(app);
createServer(handler).listen(8080);
// or: express().post("/interactions", handler)
```

`discord0 deploy` has no `node` target, because you start the process yourself.
Sync commands with `discord0 sync`, which registers them globally by default.
`discord0 sync --scope guild` uses your test server, and `discord0 dev` still
syncs to it as you edit.
