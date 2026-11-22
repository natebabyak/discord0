# Localization and entitlements

Combines Discord's typed command localizations with monetization entitlement
checks in a single small bot.

## Features shown

- **Typed localizations** (`name_localizations`, `description_localizations`) on
  commands, options, and choices, checked against Discord's `LocaleKey`.
- **User vs. server locales** (`c.locale` for ephemeral replies, `c.guildLocale`
  for public server replies, with a plain-object fallback to `en-US` in
  [`src/i18n.ts`](src/i18n.ts)).
- **Entitlement inspection** (`c.hasEntitlement()`, `c.entitlements`) in `/plan`
  — ignoring deleted entitlements automatically.
- **SKU gating** (`c.requireEntitlement()`) in `/export`, replying with a
  localized upgrade prompt and a `ButtonStyle.Premium` button when the user
  lacks the SKU, and running a deferred Pro reply when they have it.

## Run the tests

```sh
bun test
```
