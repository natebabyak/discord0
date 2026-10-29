import type { AutocompleteContext } from "./contexts/autocomplete-context";
import type { InteractionHandlingOptions } from "./router-types";

/** Finish an autocomplete response, falling back to an empty list by the deadline. */
export async function handleAutocomplete(
  ctx: AutocompleteContext,
  run: ((ctx: AutocompleteContext) => void | Promise<void>) | undefined,
  { delay, reportError }: InteractionHandlingOptions,
): Promise<void> {
  const fallback = async () => {
    if (!ctx.acknowledged) await ctx.choices([]);
  };
  const timer = setTimeout(() => {
    void fallback().catch(reportError);
  }, delay);
  try {
    await run?.(ctx);
  } catch (error) {
    reportError(error);
  } finally {
    clearTimeout(timer);
    await fallback();
  }
}
