# @discord0/adapter-aws

Serve a [discord0](../discord0) app from an AWS Lambda Function URL.

```sh
bun add -d @discord0/adapter-aws
bunx discord0 deploy aws --prod
```

`discord0 deploy aws` bundles your app into `.discord0/aws/index.mjs` for the
Node.js 22 runtime and writes a `serverless.json` for
[Serverless Framework v3](https://www.serverless.com/framework/docs-v3). It then
runs `bun x serverless@3 deploy --stage dev`, or `--stage prod` with `--prod`.
v3 needs only your usual AWS credentials (environment variables or
`~/.aws`), with no Serverless account. The function URL uses
`InvokeMode: RESPONSE_STREAM`. Discord gets the response when the stream ends,
and the invocation runs until every `waitUntil` promise settles, so deferred
replies can finish. The generated function times out after 60 seconds.

The deployment reads `DISCORD_PUBLIC_KEY` and `DISCORD_BOT_TOKEN` from SSM
Parameter Store, under the project's name, each time you deploy. Create them
first:

```sh
aws ssm put-parameter --name /my-bot/DISCORD_PUBLIC_KEY --type SecureString --value …
aws ssm put-parameter --name /my-bot/DISCORD_BOT_TOKEN --type SecureString --value …
```

In an existing Lambda project, point a Function URL with response streaming at
a module like this. `aws()` uses the runtime's `awslambda` global, so a
buffered invoke mode won't work.

```ts
import { aws } from "@discord0/adapter-aws";

import app from "./src/index";

export const handler = aws(app);
```
