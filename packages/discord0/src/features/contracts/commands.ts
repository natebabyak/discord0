import type { CommandDefinition } from "../../commands/types";
import { featureContract } from "../define-feature";

export interface CommandsFeatureAPI {
  readonly commands: readonly CommandDefinition[];
  register(command: CommandDefinition): this;
}
export interface CommandsFeatureOptions {
  commands?: Iterable<CommandDefinition>;
}
export const commandsContract = featureContract<"commands", CommandsFeatureAPI>(
  "commands",
);
