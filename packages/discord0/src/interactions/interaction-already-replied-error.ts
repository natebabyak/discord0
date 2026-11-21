export class InteractionAlreadyRepliedError extends Error {
  constructor() {
    super("This interaction has already been acknowledged");
    this.name = "InteractionAlreadyRepliedError";
  }
}
