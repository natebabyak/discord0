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

The store reserves bucket and global capacity together before each request.
When Discord reports a bucket's remaining capacity, the store can grant
several concurrent requests within that capacity. A request that already
knows it must wait sleeps locally.

Custom stores implement two atomic operations. `reserve(attempt)` either
grants one request or returns a retry time. `observe(attempt, grant, response)`
releases a discovery request and records Discord's updated limits. These
operations replace the earlier route-hash, bucket, and global methods.
