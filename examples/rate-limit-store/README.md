# Shared rate-limit stores

Discord allows 50 bot requests per second per token. discord0 tracks that cap,
and the per-route buckets, in memory by default. On serverless hosts, each cold
isolate gets its own budget, so a traffic spike can fan out into many 429s or a
temporary Cloudflare ban.

Pass one `RateLimitStore` through `new Discord({ rateLimitStore })` so every
isolate that shares the token coordinates:

| File                                                         | Backend                                                       |
| ------------------------------------------------------------ | ------------------------------------------------------------- |
| [`src/upstash-redis-store.ts`](src/upstash-redis-store.ts)   | [Upstash Redis](https://upstash.com) over REST (`fetch` only) |
| [`src/durable-object-store.ts`](src/durable-object-store.ts) | Cloudflare Durable Object sketch                              |

```ts
import { Discord, MemoryRateLimitStore } from "discord0";

// One process or a test suite: share one in-memory store across clients.
const rateLimitStore = new MemoryRateLimitStore();

const app = new Discord({ rateLimitStore });
```

The limiter skips the store when local state already requires waiting, and
contacts it when taking a global slot or saving bucket or global-reset
updates. A request that was already going to wait does not pay a round trip.
