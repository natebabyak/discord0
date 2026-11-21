import type { InteractionContext } from "./contexts/interaction";
import type { InteractionHandlingOptions } from "./router-types";
import type { MessageData } from "./types";

/** Run a message handler with automatic deferral and a single error response. */
export async function handleMessage(
  ctx: InteractionContext,
  run: (() => unknown) | undefined,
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
    else {
      const result = await run();
      await automaticAcknowledgement;
      // A returned message is a reply, so `() => "Pong!"` is a whole handler.
      if (
        (typeof result === "string" ||
          (typeof result === "object" && result !== null)) &&
        (!ctx.acknowledged || ctx.deferred)
      )
        await ctx.reply(result as string | MessageData);
    }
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
