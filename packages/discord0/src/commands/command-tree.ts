import {
  type APIApplicationCommandInteractionDataOption,
  ApplicationCommandOptionType,
  ApplicationCommandType,
} from "discord-api-types/v10";

import { Discord0Error, suggestName } from "../errors";
import type { CommandData, CommandOption } from "./types";

/**
 * Discord's documented limits for application commands:
 * https://discord.com/developers/docs/interactions/application-commands
 */
export const limits = {
  /** Top-level commands per scope, by command type. */
  commands: {
    [ApplicationCommandType.ChatInput]: 100,
    [ApplicationCommandType.User]: 15,
    [ApplicationCommandType.Message]: 15,
  } as Record<number, number>,
  /** Options, subcommands, or groups per level. */
  options: 25,
  /** Combined name, description, and value characters per command. */
  characters: 8000,
  description: 100,
};

const namePattern = /^[-_ʼ\p{L}\p{N}\p{sc=Deva}\p{sc=Thai}]{1,32}$/u;

/** A slash command handled by one handler. */
export interface Leaf<Run = unknown> {
  kind: "leaf";
  data: CommandData;
  run: Run;
}
/** A slash command or group whose children are mounted from a sub-app. */
export interface Branch<Run = unknown> {
  kind: "branch";
  data: CommandData;
  children: Node<Run>[];
}
/** A user or message context menu command. */
export interface Menu<Run = unknown> {
  kind: "menu";
  data: CommandData;
  run: Run;
}
export type Node<Run = unknown> = Leaf<Run> | Branch<Run>;
export type TopLevel<Run = unknown> = Node<Run> | Menu<Run>;

/** Fields a subcommand or subcommand group may carry. */
const nestedFields = new Set([
  "name",
  "name_localizations",
  "description",
  "description_localizations",
  "options",
  "type",
]);

export function isNested(option: { type: number }): boolean {
  return (
    option.type === ApplicationCommandOptionType.Subcommand ||
    option.type === ApplicationCommandOptionType.SubcommandGroup
  );
}

export function checkName(name: string, what: string): void {
  if (!namePattern.test(name) || name !== name.toLowerCase())
    throw new Discord0Error(
      "INVALID_COMMAND_NAME",
      `Invalid ${what} name "${name}": use 1-32 lowercase letters, numbers, - or _`,
      suggestName(name, 32, "unicode")
        ? {
            fix: `Rename it, for example to "${suggestName(name, 32, "unicode")}". To show "${name}" to users, set name_localizations.`,
          }
        : {},
    );
}

export function checkDescription(description: unknown, what: string): void {
  if (
    typeof description !== "string" ||
    description.length < 1 ||
    description.length > limits.description
  )
    throw new Discord0Error(
      "INVALID_DESCRIPTION",
      `${what} needs a description of 1-${limits.description} characters${typeof description === "string" ? `, but its description has ${description.length}` : ""}`,
    );
}

/** The definition sent to Discord for a top-level command. */
export function toCommandData(node: TopLevel): CommandData {
  if (node.kind !== "branch") return structuredClone(node.data);
  return {
    ...structuredClone(node.data),
    type: ApplicationCommandType.ChatInput,
    options: node.children.map(toOption),
  };
}

function toOption(node: Node): CommandOption {
  const { name, name_localizations, description, description_localizations } =
    node.data;
  const base = {
    name,
    ...(name_localizations ? { name_localizations } : {}),
    description: description ?? "",
    ...(description_localizations ? { description_localizations } : {}),
  };
  if (node.kind === "leaf")
    return structuredClone({
      ...base,
      type: ApplicationCommandOptionType.Subcommand,
      options: [...(node.data.options ?? [])],
    }) as CommandOption;
  return {
    ...structuredClone(base),
    type: ApplicationCommandOptionType.SubcommandGroup,
    options: node.children.map(toOption) as never,
  };
}

/** Full path of `node` under `prefix`, as typed in Discord: `"ticket open"`. */
export function pathOf(prefix: readonly string[], name: string): string {
  return [...prefix, name].join(" ");
}

/**
 * Validates a sub-app's nodes as children of a command (depth 1) or of a
 * group (depth 2), throwing with the first problem found.
 */
export function checkChildren(
  nodes: readonly Node[],
  prefix: readonly string[],
): void {
  if (nodes.length === 0)
    throw new Discord0Error(
      "EMPTY_COMMAND_GROUP",
      `/${prefix.join(" ")} needs at least one subcommand`,
    );
  if (nodes.length > limits.options)
    throw new Discord0Error(
      "TOO_MANY_SUBCOMMANDS",
      `/${prefix.join(" ")} has ${nodes.length} subcommands and groups; Discord allows ${limits.options}`,
    );
  for (const node of nodes) {
    const path = pathOf(prefix, node.data.name);
    checkName(node.data.name, `/${path}`);
    checkDescription(node.data.description, `/${path}`);
    const extra = Object.keys(node.data).filter(
      (key) =>
        !nestedFields.has(key) &&
        node.data[key as keyof CommandData] !== undefined,
    );
    if (extra.length)
      throw new Discord0Error(
        "SUBCOMMAND_FIELD",
        `/${path} sets ${extra.join(", ")}, which only top-level commands support`,
        {
          fix: `Remove ${extra.join(", ")} from /${path} and set it on the mount: route({ name: "${prefix[0]}", description, ${extra[0]} }, subApp).`,
        },
      );
    if (node.kind === "leaf") {
      if (node.data.options?.some(isNested))
        throw new Discord0Error(
          "COMMAND_TOO_DEEP",
          `/${path} defines its own subcommands; mount a sub-app instead, since Discord allows only command, group, and subcommand`,
        );
    } else if (
      prefix.length > 1 ||
      node.children.some((c) => c.kind !== "leaf")
    )
      throw new Discord0Error(
        "COMMAND_TOO_DEEP",
        `/${path} would nest too deeply; Discord allows only command, group, and subcommand`,
      );
    else checkChildren(node.children, [...prefix, node.data.name]);
  }
}

/** Throws when a top-level command exceeds Discord's 8000 character budget. */
export function checkSize(data: CommandData): void {
  const size = characters(data);
  if (size > limits.characters)
    throw new Discord0Error(
      "COMMAND_TOO_LARGE",
      `/${data.name} uses ${size} characters across its names, descriptions, and choices; Discord allows ${limits.characters}`,
    );
}

type Sized = {
  name: string;
  name_localizations?: Record<string, string> | null;
  description?: string | null;
  description_localizations?: Record<string, string> | null;
  value?: unknown;
  options?: readonly unknown[] | null;
  choices?: readonly unknown[] | null;
};

/** Only the longest localization of each field counts, the default included. */
function longest(
  value: string | null | undefined,
  localizations: Record<string, string> | null | undefined,
): number {
  return Math.max(
    value?.length ?? 0,
    ...Object.values(localizations ?? {}).map((text) => text.length),
  );
}

function characters(entry: Sized): number {
  let total =
    longest(entry.name, entry.name_localizations) +
    longest(entry.description, entry.description_localizations);
  if (entry.value !== undefined) total += String(entry.value).length;
  for (const child of [...(entry.options ?? []), ...(entry.choices ?? [])])
    total += characters(child as Sized);
  return total;
}

/**
 * The subcommand path of a chat input interaction, from the root name down to
 * each nested subcommand, with the options received at every level.
 */
export function interactionPaths(data: {
  name: string;
  options?: readonly APIApplicationCommandInteractionDataOption[];
}): {
  path: string;
  options: readonly APIApplicationCommandInteractionDataOption[];
}[] {
  const paths = [];
  const names = [data.name];
  let options = data.options ?? [];
  paths.push({ path: data.name, options });
  for (;;) {
    const [first] = options;
    if (options.length !== 1 || !first || !isNested(first)) break;
    names.push(first.name);
    options = "options" in first ? (first.options ?? []) : [];
    paths.push({ path: names.join(" "), options });
  }
  return paths.reverse();
}
