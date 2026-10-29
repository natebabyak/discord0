import { createClient } from "discord0/core";
import { syncCommands } from "discord0/commands/sync";

export const app = createClient({ features: {} });
export const sync = () => syncCommands(app.rest, [], { applicationId: "1" });
