# Outside-API webhooks

Accepts signed HTTP requests from outside services and posts updates to Discord
without setting up a separate REST client.

## Features shown

- **Built-in HMAC verification** (`verifyHmac`) on `POST /webhooks/github`,
  returning `202` immediately and posting a Components v2 release card or push
  summary to a channel through `c.waitUntil(c.send(...))`.
- **Custom verifier and multiple HTTP methods** (`methods: ["GET", "POST"]`) on
  `/webhooks/alerts`: answers bearer-authed `GET` health probes and verifies
  timestamped `<timestamp>.<body>` HMAC signatures on `POST`.
- **Discord webhook delivery** (`c.executeWebhook`) so alerts post without a bot
  token.
- **Route introspection** (`app.webhooks`) exposed through `/webhooks`.

## Run the tests

```sh
bun test
```
