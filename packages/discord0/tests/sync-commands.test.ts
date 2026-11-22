import { afterEach, describe, expect, test } from "bun:test";

import { syncCommands } from "../src/commands/sync-commands";
import { createREST } from "../src/rest/create-rest";

const applicationId = "100000000000000001";
const guildId = "100000000000000002";
const originalApplicationId = process.env.APPLICATION_ID;
const originalDiscordApplicationId = process.env.DISCORD_APPLICATION_ID;

afterEach(() => {
  if (originalApplicationId === undefined) delete process.env.APPLICATION_ID;
  else process.env.APPLICATION_ID = originalApplicationId;
  if (originalDiscordApplicationId === undefined)
    delete process.env.DISCORD_APPLICATION_ID;
  else process.env.DISCORD_APPLICATION_ID = originalDiscordApplicationId;
});

describe("command sync setup errors", () => {
  test.each([undefined, "", "   "])(
    "rejects missing or empty token %j before any transport call",
    async (token) => {
      process.env.APPLICATION_ID = "";
      process.env.DISCORD_APPLICATION_ID = "";
      let calls = 0;
      const rest = createREST({
        token,
        fetch: async () => {
          calls++;
          return Response.json({ id: applicationId });
        },
      });
      for (const options of [
        {},
        { applicationId: "" },
        { applicationId },
        { applicationId, guildId },
      ]) {
        await expect(syncCommands(rest, [], options)).rejects.toThrow(
          "DISCORD_BOT_TOKEN",
        );
      }
      expect(calls).toBe(0);
    },
  );

  test.each(["http", "network", "no data"])(
    "failed application lookup (%s) explains APPLICATION_ID and preserves the cause",
    async (failure) => {
      delete process.env.APPLICATION_ID;
      delete process.env.DISCORD_APPLICATION_ID;
      const requests: string[] = [];
      const networkError = new Error("Connection failed");
      const rest = createREST({
        token: "test-token",
        fetch: async (request) => {
          requests.push(`${request.method} ${new URL(request.url).pathname}`);
          if (failure === "network") throw networkError;
          if (failure === "no data") return new Response(null, { status: 204 });
          return Response.json({ message: "Unauthorized" }, { status: 401 });
        },
      });
      const error: unknown = await syncCommands(rest, []).catch(
        (error: unknown) => error,
      );
      expect(error).toBeInstanceOf(Error);
      if (!(error instanceof Error)) throw error;
      expect(error.message).toContain("Set APPLICATION_ID");
      expect(error.cause).toBeInstanceOf(Error);
      if (failure === "network") expect(error.cause).toBe(networkError);
      if (failure === "http")
        expect(error.cause).toMatchObject({ status: 401 });
      expect(requests).toEqual(["GET /api/v10/applications/@me"]);
    },
  );
});
