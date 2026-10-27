import { createTask } from "discord0";

export default createTask({ expression: "0 9 * * *", timezone: "UTC" }).handler(
  () => {
    console.log("Build the daily digest here.");
  },
);
