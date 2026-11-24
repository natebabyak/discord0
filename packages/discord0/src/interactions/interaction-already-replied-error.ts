import { Discord0Error } from "../errors";

/**
 * Thrown when a handler attempts to send a second initial response to an
 * already-acknowledged interaction. Use `c.editReply()` or `c.followUp()`
 * instead.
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
