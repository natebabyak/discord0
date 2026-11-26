import { Discord0Error } from "../errors";
const SEPARATOR = ":";
const MAX_LENGTH = 100;
const PARAM = /^\{([A-Za-z_$][\w$]*)\}$/;

/**
 * Key-value map of string parameters extracted from a {@link CustomId} template.
 *
 * @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference)
 */
export type CustomIdParams = Readonly<Record<string, string>>;

type ParamName<Segment extends string> = Segment extends `{${infer Name}}`
  ? Name
  : never;
type ParamNames<Template extends string> =
  Template extends `${infer Head}${typeof SEPARATOR}${infer Rest}`
    ? ParamName<Head> | ParamNames<Rest>
    : ParamName<Template>;

/**
 * Infers the typed parameter record for a custom ID template. For
 * `"approve:{itemId}"`, it is `{ readonly itemId: string }`.
 *
 * @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference)
 */
export type InferCustomIdParams<Template extends string> =
  string extends Template
    ? CustomIdParams
    : { readonly [Name in ParamNames<Template>]: string };

type Segment = { literal: string } | { param: string };

/**
 * Builds and matches the Discord `custom_id` strings of one template, whose
 * segments are separated by `:`. Create one with {@link createCustomId}.
 *
 * The constructor throws `INVALID_CUSTOM_ID_TEMPLATE` for an empty or brace
 * segment that isn't a `{name}` parameter, a repeated parameter, a template
 * with no parameters, or one that can't fit in 100 characters.
 *
 * @example
 * ```ts
 * import { createCustomId } from "discord0";
 *
 * const approve = createCustomId("approve:{id}");
 * const id = approve.id({ id: "42" }); // "approve:42"
 * app.component(approve, (c) => c.update(`Approved ${c.params.id}`));
 * ```
 *
 * @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference)
 */
export class CustomId<Params extends CustomIdParams = CustomIdParams> {
  readonly #segments: readonly Segment[];

  constructor(readonly template: string) {
    const names = new Set<string>();
    this.#segments = template.split(SEPARATOR).map((segment) => {
      const param = PARAM.exec(segment)?.[1];
      if (param !== undefined) {
        if (names.has(param))
          throw new Discord0Error(
            "INVALID_CUSTOM_ID_TEMPLATE",
            `Duplicate custom ID parameter {${param}} in ${template}`,
          );
        names.add(param);
        return { param };
      }
      if (!segment.length || /[{}]/.test(segment))
        throw new Discord0Error(
          "INVALID_CUSTOM_ID_TEMPLATE",
          `Invalid custom ID template: ${template}`,
        );
      return { literal: segment };
    });
    if (!names.size)
      throw new Discord0Error(
        "INVALID_CUSTOM_ID_TEMPLATE",
        `Custom ID template has no parameters: ${template}`,
        { fix: `Register the exact ID instead: "${template}".` },
      );
    // Each parameter needs at least one character.
    if (this.#segments.reduce(segmentLength, -1) > MAX_LENGTH)
      throw new Discord0Error(
        "INVALID_CUSTOM_ID_TEMPLATE",
        `Custom ID template cannot fit in ${MAX_LENGTH} characters: ${template}`,
      );
  }

  /**
   * Builds a custom ID from `params`. Throws `INVALID_CUSTOM_ID` when a value
   * is empty or contains `:`, or when the result exceeds 100 characters.
   */
  id(params: Params): string {
    const customId = this.#segments
      .map((segment) => {
        if ("literal" in segment) return segment.literal;
        const value = params[segment.param];
        if (typeof value !== "string" || !value.length)
          throw new Discord0Error(
            "INVALID_CUSTOM_ID",
            `Missing custom ID parameter: ${segment.param} (template ${this.template})`,
          );
        if (value.includes(SEPARATOR))
          throw new Discord0Error(
            "INVALID_CUSTOM_ID",
            `Custom ID parameter ${segment.param} cannot contain "${SEPARATOR}", but got ${JSON.stringify(value)}`,
          );
        return value;
      })
      .join(SEPARATOR);
    if (customId.length > MAX_LENGTH)
      throw new Discord0Error(
        "INVALID_CUSTOM_ID",
        `Custom ID exceeds ${MAX_LENGTH} characters (${customId.length}): ${customId}`,
      );
    return customId;
  }

  /** Returns the parsed parameters, or `undefined` when the ID does not match. */
  match(customId: string): Params | undefined {
    const parts = customId.split(SEPARATOR);
    if (parts.length !== this.#segments.length) return undefined;
    const params: Record<string, string> = {};
    for (const [index, segment] of this.#segments.entries()) {
      const part = parts[index]!;
      if ("literal" in segment) {
        if (part !== segment.literal) return undefined;
      } else if (!part.length) return undefined;
      else params[segment.param] = part;
    }
    return params as Params;
  }

  /** Whether some custom ID matches both templates. */
  overlaps(other: CustomId): boolean {
    const segments = other.#segments;
    return (
      segments.length === this.#segments.length &&
      this.#segments.every((segment, index) => {
        const theirs = segments[index]!;
        return (
          !("literal" in segment) ||
          !("literal" in theirs) ||
          segment.literal === theirs.literal
        );
      })
    );
  }
}

function segmentLength(total: number, segment: Segment): number {
  return total + 1 + ("literal" in segment ? segment.literal.length : 1);
}

/**
 * Creates a typed {@link CustomId} template for component and modal routing.
 * Segments are separated by `:`, and `{name}` segments become typed parameters
 * on `c.params` and `template.id(...)`. A template needs at least one
 * parameter. Register an ID without one as a plain string.
 *
 * @example
 * ```ts
 * import { createButton, createCustomId } from "discord0";
 *
 * const counter = createCustomId("counter:{action}:{count}");
 * const button = createButton({
 *   custom_id: counter.id({ action: "inc", count: "0" }),
 *   label: "+1",
 * });
 * app.component(counter, (c) => c.update(`Count: ${c.params.count}`));
 * ```
 *
 * @see [Component reference in Discord's documentation](https://discord.com/developers/docs/components/reference)
 */
export function createCustomId<const Template extends string>(
  template: Template &
    (string extends Template
      ? unknown
      : [ParamNames<Template>] extends [never]
        ? never
        : unknown),
): CustomId<InferCustomIdParams<Template>> {
  return new CustomId(template);
}
