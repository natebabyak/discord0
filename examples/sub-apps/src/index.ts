import { Discord } from "discord0";

import { math } from "./math";

const app = new Discord().route("math", "Basic arithmetic", math);

export default app;
