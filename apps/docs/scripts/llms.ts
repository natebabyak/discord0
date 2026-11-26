/**
 * Writes the llms.txt convention files (https://llmstxt.org) into `public/`
 * before each docs build:
 *
 * - `llms.txt`: an index of every page with its one-line description
 * - `llms-full.txt`: every page's Markdown in sidebar order, for loading the
 *   whole documentation into a model's context
 *
 * Both files are generated at build time and are not committed.
 */
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";

const root = join(import.meta.dir, "..");
const content = join(root, "src/content/docs");
const site = "https://discord0.babyak.dev";
const order = ["start", "guides", "adapters", "reference"];
const sections: Record<string, string> = {
  start: "Start here",
  guides: "Guides",
  adapters: "Adapters",
  reference: "Reference",
};

interface Page {
  section: string;
  slug: string;
  title: string;
  description: string;
  order: number;
  body: string;
}

function frontmatter(text: string): [Record<string, string>, string] {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!match) return [{}, text];
  const fields: Record<string, string> = {};
  for (const line of match[1]!.split("\n")) {
    const field = /^(\w+):\s*(.+)$/.exec(line);
    if (field) fields[field[1]!] = field[2]!.replace(/^["']|["']$/g, "");
  }
  const order = /^\s+order:\s*(\d+)/m.exec(match[1]!);
  if (order) fields.order = order[1]!;
  return [fields, text.slice(match[0].length)];
}

/** Drops MDX imports and Starlight components, keeping their text content. */
function toMarkdown(body: string): string {
  return body
    .replace(/^import .*$\n?/gm, "")
    .replace(
      /^\s*<\/?(Steps|Aside|Tabs|TabItem|AdapterPicker)\b[^>]*>\s*$\n?/gm,
      "",
    )
    .replace(/<!--[\s\S]*?-->\n*/g, "")
    .trim();
}

const pages: Page[] = [];
for (const file of await readdir(content, { recursive: true })) {
  if (!/\.mdx?$/.test(file) || !file.includes("/")) continue;
  const [fields, body] = frontmatter(
    await readFile(join(content, file), "utf8"),
  );
  const section = file.split("/")[0]!;
  if (!order.includes(section)) continue;
  pages.push({
    section,
    slug: relative(content, join(content, file)).replace(/\.mdx?$/, ""),
    title: fields.title ?? file,
    description: fields.description ?? "",
    order: Number(fields.order ?? 99),
    body: toMarkdown(body),
  });
}
pages.sort(
  (a, b) =>
    order.indexOf(a.section) - order.indexOf(b.section) ||
    a.order - b.order ||
    a.title.localeCompare(b.title),
);

const url = (page: Page) => `${site}/${page.slug}/`;
const index = [
  "# discord0",
  "",
  "> The Discord application framework that scales to zero. It answers Discord HTTP interactions on serverless hosts (Cloudflare Workers, Vercel, Netlify, AWS Lambda, Node.js, Bun), with no Gateway connection.",
  "",
  "Agents: the package ships a primer at `node_modules/discord0/skills/discord0/SKILL.md` and the error reference at `node_modules/discord0/ERRORS.md`. Every discord0 error starts with a code such as `[DUPLICATE_COMMAND]`, which has a section in the [error reference](" +
    `${site}/reference/errors/).`,
  "",
  ...order.flatMap((section) => [
    `## ${sections[section]}`,
    "",
    ...pages
      .filter((page) => page.section === section)
      .map((page) => `- [${page.title}](${url(page)}): ${page.description}`),
    "",
  ]),
  "## Optional",
  "",
  `- [Full documentation](${site}/llms-full.txt): every page above in one file`,
  "- [Source](https://github.com/natebabyak/discord0)",
  "",
].join("\n");

const full = [
  "# discord0 documentation",
  "",
  ...pages.map(
    (page) => `# ${page.title}\n\nSource: ${url(page)}\n\n${page.body}\n`,
  ),
].join("\n");

await Bun.write(join(root, "public/llms.txt"), index);
await Bun.write(join(root, "public/llms-full.txt"), full);
console.log(`Wrote llms.txt and llms-full.txt (${pages.length} pages)`);
