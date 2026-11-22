import { ApplicationCommandOptionType, Discord } from "discord0";

import { pickCopy } from "./i18n";

/** SKU ID for the Pro subscription: set `PRO_SKU_ID` in `.env`. */
const proSkuId = () => {
  const id = process.env.PRO_SKU_ID;
  if (!id) throw new Error("Set PRO_SKU_ID");
  return id;
};

const app = new Discord();

// Localized command, option, and choices. Uses `c.guildLocale` for public
// server greetings and `c.locale` for private ones.
app.command(
  {
    name: "greet",
    description: "Send a localized greeting",
    name_localizations: { fr: "saluer", "es-ES": "saludar" },
    description_localizations: {
      fr: "Envoyer un message de bienvenue",
      "es-ES": "Enviar un saludo localizado",
    },
    options: [
      {
        type: ApplicationCommandOptionType.String,
        name: "style",
        description: "Tone of the greeting",
        name_localizations: { fr: "ton", "es-ES": "tono" },
        description_localizations: {
          fr: "Ton du message",
          "es-ES": "Tono del saludo",
        },
        choices: [
          {
            name: "Friendly",
            value: "friendly",
            name_localizations: { fr: "Amical", "es-ES": "Cercano" },
          },
          {
            name: "Formal",
            value: "formal",
            name_localizations: { fr: "Formel", "es-ES": "Formal" },
          },
        ],
      },
      {
        type: ApplicationCommandOptionType.Boolean,
        name: "public",
        description: "Post publicly in the server's language",
        name_localizations: { fr: "public", "es-ES": "publico" },
        description_localizations: {
          fr: "Publier dans la langue du serveur",
          "es-ES": "Publicar en el idioma del servidor",
        },
      },
    ],
  },
  async (c) => {
    const style = c.options.style === "formal" ? "formal" : "friendly";
    if (c.options.public) {
      const copy = pickCopy(c.guildLocale ?? c.locale);
      return copy.greeting[style];
    }
    const copy = pickCopy(c.locale);
    await c.replyEphemeral(copy.greeting[style]);
  },
);

// Checks `c.hasEntitlement()` to show the user's current plan in their locale.
app.command(
  {
    name: "plan",
    description: "Check your current plan",
    name_localizations: { fr: "forfait", "es-ES": "plan" },
    description_localizations: {
      fr: "Vérifier votre forfait actuel",
      "es-ES": "Consultar tu plan actual",
    },
  },
  async (c) => {
    const copy = pickCopy(c.locale);
    const hasPro = c.hasEntitlement(proSkuId());
    const activeCount = c.entitlements.filter((e) => !e.deleted).length;
    const summary = hasPro ? copy.planPro : copy.planFree;
    await c.replyEphemeral(`${summary} (${activeCount})`);
  },
);

// Gates a Pro feature with `c.requireEntitlement()`, replying with a Premium
// button in the user's locale when the SKU is missing.
app.command(
  {
    name: "export",
    description: "Export a report (Pro)",
    name_localizations: { fr: "exporter", "es-ES": "exportar" },
    description_localizations: {
      fr: "Exporter un rapport (Pro)",
      "es-ES": "Exportar un informe (Pro)",
    },
    options: [
      {
        type: ApplicationCommandOptionType.String,
        name: "format",
        description: "Output file format",
        required: true,
        choices: [
          { name: "CSV", value: "csv" },
          { name: "JSON", value: "json" },
        ],
      },
    ],
  },
  async (c) => {
    const copy = pickCopy(c.locale);
    if (
      !(await c.requireEntitlement(proSkuId(), { content: copy.upgradePrompt }))
    )
      return;

    await c.defer(true);
    return copy.exportReady(c.options.format);
  },
);

export default app;
