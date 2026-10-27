import type { DiscordREST } from "../rest/types";

export async function resolveApplicationId(rest: DiscordREST): Promise<string> {
  const application = await rest.GET("/applications/@me");
  if (!application.data)
    throw new Error("Discord did not return the current application");
  return application.data.id;
}
