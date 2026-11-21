import type { AutocompleteContext } from "./contexts/autocomplete";
import type { InteractionHandlingOptions } from "./router-types";
import type { AutocompleteChoices } from "./types";

/** Finish an autocomplete response, falling back to an empty list by the deadline. */
export async function handleAutocomplete(
  ctx: AutocompleteContext,
  run: ((ctx: AutocompleteContext) => unknown) | undefined,
  { delay, reportError }: InteractionHandlingOptions,
): Promise<void> {
  const fallback = async () => {
    if (!ctx.acknowledged) await ctx.choices([]);
  };
  const timer = setTimeout(() => {
    void fallback().catch(reportError);
  }, delay);
  try {
    const result = await run?.(ctx);
    if (Array.isArray(result) && !ctx.acknowledged)
      await ctx.choices(result as AutocompleteChoices);
  } catch (error) {
    reportError(error);
  } finally {
    clearTimeout(timer);
    await fallback();
  }
}
