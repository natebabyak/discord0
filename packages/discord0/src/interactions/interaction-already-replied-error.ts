import { Discord0Error } from "../errors";

/**
 * Thrown when a handler sends a second initial response, such as a second
 * `c.reply()` or `c.defer()`, or `c.choices()` twice. Its code is
 * `ALREADY_ACKNOWLEDGED`. Use `c.editReply()` or `c.followUp()` for later
 * messages.
 *
 * @see [ALREADY_ACKNOWLEDGED](https://discord0.babyak.dev/reference/errors/#already_acknowledged)
 */
export class InteractionAlreadyRepliedError extends Discord0Error {
  override name = "InteractionAlreadyRepliedError";

  constructor() {
    super(
      "ALREADY_ACKNOWLEDGED",
      "This interaction has already been acknowledged",
    );
  }
}
