import starlight from "@astrojs/starlight";
import svelte from "@astrojs/svelte";
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://discord0.babyak.dev",
  vite: {
    // Starlight is bundled for prerendering. Load satteri, its Markdown parser,
    // from node_modules instead, so its native binding resolves under Bun's
    // isolated installs. That's why it's a direct dependency.
    environments: { prerender: { resolve: { external: ["satteri"] } } },
  },
  integrations: [
    starlight({
      title: "Discord0",
      description:
        "A minimal, Hono-style router for Discord HTTP interactions, deployed to serverless hosts.",
      logo: { src: "./src/assets/logo.svg", replacesTitle: false },
      social: [
        {
          icon: "github",
          label: "GitHub",
          href: "https://github.com/natebabyak/discord0",
        },
      ],
      editLink: {
        baseUrl: "https://github.com/natebabyak/discord0/edit/main/apps/docs/",
      },
      sidebar: [
        {
          label: "Start here",
          items: [
            { slug: "start/quick-start" },
            { slug: "start/credentials" },
            { slug: "start/local-development" },
            { slug: "start/deploy" },
          ],
        },
        {
          label: "Guides",
          items: [
            { slug: "guides/configuration" },
            { slug: "guides/switching-adapters" },
            { slug: "guides/deferred-work" },
            { slug: "guides/features" },
            { slug: "guides/scheduled-tasks" },
            { slug: "guides/webhooks" },
            { slug: "guides/events" },
            { slug: "guides/testing" },
            { slug: "guides/ai-agents" },
          ],
        },
        {
          label: "Adapters",
          items: [{ autogenerate: { directory: "adapters" } }],
        },
        {
          label: "Reference",
          items: [{ autogenerate: { directory: "reference" } }],
        },
      ],
    }),
    svelte(),
  ],
});
