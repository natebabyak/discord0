"use client";

import Link from "next/link";
import { useState } from "react";

const adapters = [
  {
    name: "cloudflare",
    label: "Cloudflare Workers",
    limit: "30 seconds after the response",
  },
  {
    name: "vercel",
    label: "Vercel Functions",
    limit: "the function's max duration (300 s by default)",
  },
  {
    name: "netlify",
    label: "Netlify Functions",
    limit: "60 seconds in total",
  },
  {
    name: "aws",
    label: "AWS Lambda",
    limit: "the function timeout (60 s in the generated config)",
  },
  {
    name: "node",
    label: "Node.js server",
    limit: "as long as the process runs",
  },
  {
    name: "bun",
    label: "Bun server",
    limit: "as long as the process runs",
  },
] as const;

export function AdapterPicker({
  initial = "cloudflare",
}: {
  initial?: string;
}) {
  const [selected, setSelected] = useState(initial);
  const adapter =
    adapters.find((entry) => entry.name === selected) ?? adapters[0];
  const init = `npx discord0 init my-bot --adapter ${adapter.name}`;
  const config = `import adapter from "@discord0/adapter-${adapter.name}";
import { defineConfig } from "discord0";

export default defineConfig({
  entry: "src/index.ts",
  adapter: adapter(),
  guild: process.env.DISCORD_GUILD_ID,
  sync: {
    deploy: "global",
  },
});`;

  return (
    <div className="not-prose my-6 rounded-xl border border-fd-border bg-fd-card p-4">
      <div
        className="mb-4 flex flex-wrap gap-2"
        role="radiogroup"
        aria-label="Adapter"
      >
        {adapters.map((entry) => {
          const active = entry.name === selected;
          return (
            <label
              key={entry.name}
              className={`cursor-pointer rounded-full border px-3 py-1 text-sm transition-colors has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-fd-ring ${
                active
                  ? "border-fd-primary bg-fd-primary text-fd-primary-foreground"
                  : "border-fd-border bg-fd-secondary text-fd-secondary-foreground hover:bg-fd-accent"
              }`}
            >
              <input
                type="radio"
                name="adapter"
                value={entry.name}
                checked={active}
                onChange={() => setSelected(entry.name)}
                className="sr-only"
              />
              {entry.label}
            </label>
          );
        })}
      </div>

      <p className="mb-1 text-sm text-fd-muted-foreground">Create a project</p>
      <pre className="m-0 overflow-x-auto rounded-lg bg-fd-muted p-3 font-mono text-sm">
        <code>{init}</code>
      </pre>

      <p className="mt-3 mb-1 text-sm text-fd-muted-foreground">
        Generated <code className="font-mono">discord0.config.ts</code>
      </p>
      <pre className="m-0 overflow-x-auto rounded-lg bg-fd-muted p-3 font-mono text-sm">
        <code>{config}</code>
      </pre>

      <p className="mt-4 mb-0 text-sm text-fd-muted-foreground">
        Deferred work on {adapter.label} can run for{" "}
        <strong className="font-semibold text-fd-foreground">
          {adapter.limit}
        </strong>
        .{" "}
        <Link
          href={`/adapters/${adapter.name}`}
          className="font-medium text-fd-foreground underline underline-offset-4"
        >
          Read the {adapter.label} page
        </Link>
        .
      </p>
    </div>
  );
}
