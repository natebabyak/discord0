# Discord webhook events

Receives Discord's signed HTTP webhook events at `/events` with no Gateway
connection.

## Features shown

- **Typed event handlers** (`app.event`) for `APPLICATION_AUTHORIZED`,
  `APPLICATION_DEAUTHORIZED`, `ENTITLEMENT_CREATE`, and `ENTITLEMENT_DELETE`.
- **Multiple handlers per event type**: a mounted sub-app attaches a second
  `APPLICATION_AUTHORIZED` handler that runs alongside the main handler.
- **Posting from event handlers** with `c.send()` and `c.executeWebhook()`.
- **Testing both layers**: signed HTTP requests through
  `client.sign(body, { path: "/events" })` (including Discord's `PING` check and
  `waitUntil`), plus direct `app.dispatchEvent()` calls.

## Run the tests

```sh
bun test
```
