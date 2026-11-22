import { beforeAll, expect, test } from "bun:test";

import { ButtonStyle, ComponentType } from "discord0";
import { createTestClient, testIds } from "discord0/testing";

import app from "./index";

const PRO_SKU_ID = "900000000000000001";

const client = createTestClient(app);

function proEntitlement(deleted = false) {
  return {
    id: "800000000000000001",
    sku_id: PRO_SKU_ID,
    application_id: testIds.application,
    user_id: testIds.user,
    type: 8,
    deleted,
    starts_at: "2026-01-01T00:00:00.000Z",
    ends_at: null,
  };
}

beforeAll(() => {
  process.env.PRO_SKU_ID = PRO_SKU_ID;
});

test("command definitions include typed name and description localizations", () => {
  const greet = app.commands.find((cmd) => cmd.name === "greet");
  expect(greet?.name_localizations).toEqual({
    fr: "saluer",
    "es-ES": "saludar",
  });
  expect(greet?.description_localizations).toEqual({
    fr: "Envoyer un message de bienvenue",
    "es-ES": "Enviar un saludo localizado",
  });
});

test("/greet uses c.locale for private replies, c.guildLocale for public ones, and falls back to en-US", async () => {
  const french = await client.command(
    "greet",
    { style: "formal" },
    { locale: "fr" },
  );
  expect(french.ephemeral).toBe(true);
  expect(french.reply?.content).toBe("Bonjour. Bienvenue sur le serveur.");

  const spanishServer = await client.command(
    "greet",
    { style: "friendly", public: true },
    { locale: "fr", guildId: testIds.guild, guildLocale: "es-ES" },
  );
  expect(spanishServer.ephemeral).toBe(false);
  expect(spanishServer.reply?.content).toBe("¡Hola! Te damos la bienvenida.");

  const fallback = await client.command("greet", {}, { locale: "ja" });
  expect(fallback.reply?.content).toBe("Hey there! Welcome aboard.");
});

test("/plan distinguishes active Pro entitlements from deleted or missing ones", async () => {
  const free = await client.command("plan", {}, { locale: "fr" });
  expect(free.reply?.content).toBe("Vous utilisez le forfait gratuit. (0)");

  const expired = await client.command(
    "plan",
    {},
    { locale: "fr", entitlements: [proEntitlement(true)] },
  );
  expect(expired.reply?.content).toBe("Vous utilisez le forfait gratuit. (0)");

  const pro = await client.command(
    "plan",
    {},
    { locale: "fr", entitlements: [proEntitlement(false)] },
  );
  expect(pro.reply?.content).toBe("Vous utilisez le forfait Pro. (1)");
});

test("/export replies with a localized Premium button when the SKU is missing", async () => {
  const blocked = await client.command(
    "export",
    { format: "csv" },
    { locale: "es-ES" },
  );
  expect(blocked.ephemeral).toBe(true);
  expect(blocked.deferred).toBe(false);
  expect(blocked.reply).toMatchObject({
    content: "Se requiere Pro para exportar informes.",
    components: [
      {
        type: ComponentType.ActionRow,
        components: [
          {
            type: ComponentType.Button,
            style: ButtonStyle.Premium,
            sku_id: PRO_SKU_ID,
          },
        ],
      },
    ],
  });
});

test("/export runs the deferred Pro workflow when the user owns the SKU", async () => {
  const allowed = await client.command(
    "export",
    { format: "json" },
    { locale: "fr", entitlements: [proEntitlement(false)] },
  );
  expect(allowed.deferred).toBe(true);
  expect(allowed.ephemeral).toBe(true);
  expect(allowed.reply).toEqual({ content: "Votre export JSON est prêt." });
});
