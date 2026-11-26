# discord0

The Discord application framework that scales to zero.

> [!WARNING]
> discord0 is in alpha. APIs can change between releases without notice.

Create a project:

```sh
npx discord0 init my-bot
```

Write a command:

```ts
import { Discord } from "discord0";

const app = new Discord();

app.command("ping", "Replies with Pong!", () => "Pong!");

export default app;
```

Docs: https://discord0.babyak.dev

Source: https://github.com/natebabyak/discord0

License: https://github.com/natebabyak/discord0/blob/main/LICENSE
