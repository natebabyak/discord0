import { ArrowRight, Clock, CloudUpload, Laptop, Rocket } from "lucide-react";
import Link from "next/link";

import { appDescription, gitConfig } from "@/lib/shared";

const sampleCode = `import { Discord } from "discord0";

const app = new Discord();

app.command("ping", "Replies with Pong!", () => "Pong!");
app.component("approve:{id}", (c) => c.update(\`Approved \${c.params.id}\`));

export default app;`;

const highlights = [
  {
    title: "One app, six hosts",
    icon: Rocket,
    body: "The same code runs on Cloudflare Workers, Vercel, Netlify, AWS Lambda, or a Node.js or Bun server. Pick a host with an ",
    linkText: "adapter",
    href: "/guides/switching-adapters",
    suffix: ".",
  },
  {
    title: "Slow handlers just work",
    icon: Clock,
    body: "A slow handler is deferred for you before Discord's three-second deadline, and the adapter keeps the host alive until the reply is sent. ",
    linkText: "Deferred work",
    href: "/guides/deferred-work",
    suffix: " explains each host's limits.",
  },
  {
    title: "Local first",
    icon: Laptop,
    body: "discord0 dev serves /interactions with hot reload and syncs your commands to a test server as you edit.",
    linkText: "Local development",
    href: "/start/local-development",
    suffix: " covers tunnels and syncing.",
  },
  {
    title: "Ship with one command",
    icon: CloudUpload,
    body: "discord0 deploy bundles your app, uploads it with the provider's CLI, and registers your commands. ",
    linkText: "Deploy",
    href: "/start/deploy",
    suffix: " walks through each host.",
  },
] as const;

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-12 px-6 py-16">
      <section className="flex flex-col items-center gap-6 text-center">
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          discord0
        </h1>
        <p className="max-w-2xl text-lg text-fd-muted-foreground">
          {appDescription}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/start/quick-start"
            className="inline-flex items-center gap-2 rounded-lg bg-fd-primary px-4 py-2.5 text-sm font-medium text-fd-primary-foreground transition-opacity hover:opacity-90"
          >
            Quick start
            <ArrowRight className="size-4" />
          </Link>
          <Link
            href="/start/about"
            className="inline-flex items-center rounded-lg border border-fd-border bg-fd-secondary px-4 py-2.5 text-sm font-medium text-fd-secondary-foreground transition-colors hover:bg-fd-accent"
          >
            About discord0
          </Link>
          <a
            href={`https://github.com/${gitConfig.user}/${gitConfig.repo}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center rounded-lg px-4 py-2.5 text-sm font-medium text-fd-muted-foreground transition-colors hover:text-fd-foreground"
          >
            View on GitHub
          </a>
        </div>
      </section>

      <section className="mx-auto w-full max-w-2xl overflow-hidden rounded-xl border border-fd-border bg-fd-card">
        <div className="border-b border-fd-border bg-fd-muted/50 px-4 py-2 font-mono text-xs text-fd-muted-foreground">
          src/index.ts
        </div>
        <pre className="overflow-x-auto p-4 font-mono text-sm leading-relaxed">
          <code>{sampleCode}</code>
        </pre>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        {highlights.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.title}
              className="flex flex-col gap-2 rounded-xl border border-fd-border bg-fd-card p-5"
            >
              <div className="flex items-center gap-2 font-semibold">
                <Icon className="size-4 text-fd-primary" />
                <h2>{item.title}</h2>
              </div>
              <p className="text-sm leading-relaxed text-fd-muted-foreground">
                {item.body}
                <Link
                  href={item.href}
                  className="font-medium text-fd-foreground underline underline-offset-4"
                >
                  {item.linkText}
                </Link>
                {item.suffix}
              </p>
            </div>
          );
        })}
      </section>
    </main>
  );
}
