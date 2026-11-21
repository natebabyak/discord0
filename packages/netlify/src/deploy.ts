import type { DeployTarget } from "discord0/deploy";

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const https = String.raw`(https://[^\s<>"'\x00-\x1f]+)`;

const target: DeployTarget = {
  name: "netlify",
  platform: "node",
  output: "functions/interactions.mjs",
  entry: 'export const config = { path: "/interactions" };',
  files: ({ name }) => ({
    "package.json": json({
      name,
      private: true,
      type: "module",
      engines: { node: "22.x" },
    }),
    "public/index.html": "Discord0 interactions endpoint: /interactions\n",
    "netlify.toml":
      '[build]\n  publish = "public"\n[functions]\n  directory = "functions"\n  node_bundler = "esbuild"\n',
  }),
  command: ({ prod }) => ["netlify-cli", "deploy", ...(prod ? ["--prod"] : [])],
  urlPatterns: [
    String.raw`"url"\s*:\s*"${https}`,
    String.raw`"deploy_url"\s*:\s*"${https}`,
    String.raw`(?:Deployed to production URL|Production URL):\s*<?${https}`,
    String.raw`(?:Website draft URL|Draft URL):\s*<?${https}`,
    String.raw`Deployed draft to\s+${https}`,
    String.raw`Website URL:\s*<?${https}`,
    String.raw`Unique deploy URL:\s*<?${https}`,
  ],
  urlHint: "the site URL from `netlify-cli status` or the Netlify dashboard",
};

export default target;
