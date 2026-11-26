# `@discord0/tsconfig`

Shared `tsconfig.json` files that every package and example in this monorepo
extends.

```json
{
  "extends": "@discord0/tsconfig/base.json",
  "include": ["src"]
}
```

Add `"@discord0/tsconfig": "workspace:*"` to the workspace's `devDependencies`.
