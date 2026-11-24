# Autocomplete

A single `/docs` slash command that filters documentation topics as the user
types.

## Features shown

- **Autocomplete option** (`autocomplete: true`) on a slash command option.
- **Autocomplete handler** (`app.autocomplete`) reading `c.focused?.value` and
  returning filtered `{ name, value }` choices.
