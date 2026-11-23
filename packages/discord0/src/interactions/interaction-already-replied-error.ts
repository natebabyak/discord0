import { Discord0Error } from "../errors";

/** A handler tried to give an interaction a second initial response. */
export class InteractionAlreadyRepliedError extends Discord0Error {
  override name = "InteractionAlreadyRepliedError";

  constructor() {
    super(
      "ALREADY_ACKNOWLEDGED",
      "This interaction has already been acknowledged",
    );
  }
}
