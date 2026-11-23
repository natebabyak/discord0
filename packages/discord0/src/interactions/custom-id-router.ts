import type { CustomId, CustomIdParams } from "../components/custom-id";
import { Discord0Error } from "../errors";

/** Routes exact custom IDs first, then non-overlapping custom ID templates. */
export class CustomIdRouter<Handler> {
  readonly #exact = new Map<string, Handler>();
  readonly #patterns: { pattern: CustomId; handler: Handler }[] = [];

  constructor(private readonly kind: string) {}

  /** A copy to stage additions on, so a failed batch leaves this router unchanged. */
  clone(): CustomIdRouter<Handler> {
    const copy = new CustomIdRouter<Handler>(this.kind);
    for (const [id, handler] of this.#exact) copy.#exact.set(id, handler);
    copy.#patterns.push(...this.#patterns);
    return copy;
  }

  add(customId: string | CustomId, handler: Handler): void {
    if (typeof customId === "string") {
      if (this.#exact.has(customId))
        throw new Discord0Error(
          "DUPLICATE_HANDLER",
          `Duplicate ${this.kind}: ${customId}`,
        );
      this.#exact.set(customId, handler);
      return;
    }
    for (const { pattern } of this.#patterns) {
      if (pattern.template === customId.template)
        throw new Discord0Error(
          "DUPLICATE_HANDLER",
          `Duplicate ${this.kind}: ${customId.template}`,
        );
      if (pattern.overlaps(customId))
        throw new Discord0Error(
          "DUPLICATE_HANDLER",
          `Overlapping ${this.kind} patterns: ${pattern.template} and ${customId.template}`,
        );
    }
    this.#patterns.push({ pattern: customId, handler });
  }

  match(
    customId: string,
  ): { handler: Handler; params: CustomIdParams } | undefined {
    const handler = this.#exact.get(customId);
    if (handler) return { handler, params: {} };
    for (const { pattern, handler } of this.#patterns) {
      const params = pattern.match(customId);
      if (params) return { handler, params };
    }
    return undefined;
  }
}
