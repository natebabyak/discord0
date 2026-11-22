<script lang="ts">
  // Picks an adapter and shows the matching `init` command, config, and
  // deferred-work limit. Rendered with `client:load` from MDX pages.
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
      limit: "none from the host; the process is long-lived",
    },
    {
      name: "bun",
      label: "Bun server",
      limit: "none from the host; the process is long-lived",
    },
  ] as const;

  let { initial = "cloudflare" }: { initial?: string } = $props();
  let selected = $state(initial);
  const adapter = $derived(
    adapters.find((entry) => entry.name === selected) ?? adapters[0],
  );
  const init = $derived(
    adapter.name === "cloudflare"
      ? "npx discord0 init my-bot"
      : `npx discord0 init my-bot --adapter ${adapter.name}`,
  );
  const config =
    $derived(`import adapter from "@discord0/adapter-${adapter.name}";
import { defineConfig } from "discord0";

export default defineConfig({
  adapter: adapter(),
  guild: process.env.DISCORD_GUILD_ID,
});`);
</script>

<div class="picker not-content">
  <div class="options" role="radiogroup" aria-label="Adapter">
    {#each adapters as entry (entry.name)}
      <label class:active={entry.name === selected}>
        <input
          type="radio"
          name="adapter"
          value={entry.name}
          bind:group={selected}
        />
        {entry.label}
      </label>
    {/each}
  </div>
  <p class="caption">Create a project</p>
  <pre><code>{init}</code></pre>
  <p class="caption">Generated <code>discord0.config.ts</code></p>
  <pre><code>{config}</code></pre>
  <p class="limit">
    Deferred work on {adapter.label} can run for
    <strong>{adapter.limit}</strong>.
    <a href={`/adapters/${adapter.name}/`}>Read the {adapter.label} page</a>.
  </p>
</div>

<style>
  .picker {
    border: 1px solid var(--sl-color-gray-5);
    border-radius: 0.5rem;
    padding: 1rem;
    margin-block: 1.5rem;
  }
  .options {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-bottom: 1rem;
  }
  label {
    cursor: pointer;
    border: 1px solid var(--sl-color-gray-5);
    border-radius: 999px;
    padding: 0.25rem 0.75rem;
    font-size: var(--sl-text-sm);
  }
  label.active {
    border-color: var(--sl-color-accent);
    background: var(--sl-color-accent-low);
    color: var(--sl-color-white);
  }
  label:has(input:focus-visible) {
    outline: 2px solid var(--sl-color-accent);
    outline-offset: 2px;
  }
  input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }
  .caption {
    margin: 0.75rem 0 0.25rem;
    font-size: var(--sl-text-sm);
    color: var(--sl-color-gray-2);
  }
  pre {
    margin: 0;
    padding: 0.75rem 1rem;
    overflow-x: auto;
    border-radius: 0.375rem;
    background: var(--sl-color-gray-6);
    font-size: var(--sl-text-sm);
  }
  .limit {
    margin: 1rem 0 0;
    font-size: var(--sl-text-sm);
  }
</style>
