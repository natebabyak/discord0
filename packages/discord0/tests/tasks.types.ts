import { Discord } from "../src";

// Handlers may return what c.send resolves to.
new Discord().task("standup", "0 13 * * 1-5", (c) => c.send("1", "Standup!"));
