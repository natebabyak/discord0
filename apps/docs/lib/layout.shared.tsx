import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";

import { appName, gitConfig } from "./shared";

function LogoMark() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      fill="none"
      className="size-6"
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="8" fill="#5865F2" />
      <path
        d="M16 8a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm0 3.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9Z"
        fill="#fff"
      />
    </svg>
  );
}

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: (
        <span className="inline-flex items-center gap-2 font-semibold">
          <LogoMark />
          <span>{appName}</span>
        </span>
      ),
    },
    links: [
      {
        text: "Quick start",
        url: "/start/quick-start",
      },
      {
        text: "Guides",
        url: "/guides/configuration",
      },
      {
        text: "Adapters",
        url: "/adapters/cloudflare",
      },
      {
        text: "Reference",
        url: "/reference/cli",
      },
    ],
    githubUrl: `https://github.com/${gitConfig.user}/${gitConfig.repo}`,
  };
}
