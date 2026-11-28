import { createGetUrl } from "fumadocs-core/source";

export const appName = "discord0";
export const appDescription =
  "The Discord application framework that scales to zero.";
export const siteUrl = "https://discord0.babyak.dev";
export const docsRoute = "/";
export const docsImageRoute = "/og/docs";

export const gitConfig = {
  user: "natebabyak",
  repo: "discord0",
  branch: "main",
};

const getImageUrl = createGetUrl(docsImageRoute);

export function getPageImageUrl(page: { slugs: string[]; locale?: string }) {
  const segments = [...page.slugs, "image.png"];

  return { segments, url: getImageUrl(segments, page.locale) };
}
