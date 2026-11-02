import type { InteractionContext } from "./contexts/interaction-context";
import type { InteractionHandlingOptions } from "./router-types";

/** Run a message handler with automatic deferral and a single error response. */
export async function handleMessage(
  ctx: InteractionContext,
  run: (() => void | Promise<void>) | undefined,
  { delay, ephemeral, reportError }: InteractionHandlingOptions,
): Promise<void> {
  let automaticAcknowledgement: Promise<void> | undefined;
  const timer = setTimeout(() => {
    if (!ctx.acknowledged)
      automaticAcknowledgement = ctx.defer(ephemeral).catch(reportError);
  }, delay);
  try {
    if (!run)
      await ctx.replyEphemeral("This interaction is no longer available.");
    else await run();
    await automaticAcknowledgement;
    if (!ctx.acknowledged)
      await ctx.replyEphemeral("This interaction did not produce a response.");
  } catch (error) {
    reportError(error);
    await ctx.replyError(
      "Something went wrong while handling this interaction.",
    );
  } finally {
    clearTimeout(timer);
  }
}
