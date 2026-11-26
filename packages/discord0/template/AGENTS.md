# Agent guide

This is a Discord bot built with [discord0](https://github.com/natebabyak/discord0),
a router for Discord HTTP interactions. Read
`node_modules/discord0/skills/discord0/SKILL.md` before changing the bot.

- Entry point: `src/index.ts`, which must `export default app`.
- Settings: `discord0.config.ts` (entry point, adapter, test server, command
  sync).
- Secrets: `.env`, copied from `.env.example`. Never commit it, and never
  hardcode tokens.

## Verify changes

```sh
npx discord0 test   # offline tests with discord0/testing; no Discord needed
npx tsc             # typecheck
```

`npx discord0 dev --tunnel` runs the bot against the test server and syncs
commands whenever they change. Run it only when the user asks to try the bot in
Discord.

## When something fails

discord0 errors start with a code, such as `[DUPLICATE_COMMAND]`, followed by
`Why:` and `Fix:` lines. Apply the fix. For details, search
`node_modules/discord0/ERRORS.md` for `### <CODE>`.
