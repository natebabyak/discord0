import type { LocaleKey } from "discord0";

export type SupportedLocale = Extract<LocaleKey, "en-US" | "fr" | "es-ES">;

export interface Copy {
  greeting: { friendly: string; formal: string };
  planPro: string;
  planFree: string;
  upgradePrompt: string;
  exportReady: (format: string) => string;
}

/** Plain dictionary keyed by Discord locale codes; no i18n library required. */
export const catalog: Record<SupportedLocale, Copy> = {
  "en-US": {
    greeting: {
      friendly: "Hey there! Welcome aboard.",
      formal: "Hello. Welcome to the server.",
    },
    planPro: "You are on the Pro plan.",
    planFree: "You are on the Free plan.",
    upgradePrompt: "Pro is required to export reports.",
    exportReady: (format) => `Your ${format.toUpperCase()} export is ready.`,
  },
  fr: {
    greeting: {
      friendly: "Salut ! Bienvenue parmi nous.",
      formal: "Bonjour. Bienvenue sur le serveur.",
    },
    planPro: "Vous utilisez le forfait Pro.",
    planFree: "Vous utilisez le forfait gratuit.",
    upgradePrompt: "Un forfait Pro est requis pour exporter les rapports.",
    exportReady: (format) => `Votre export ${format.toUpperCase()} est prêt.`,
  },
  "es-ES": {
    greeting: {
      friendly: "¡Hola! Te damos la bienvenida.",
      formal: "Hola. Bienvenido al servidor.",
    },
    planPro: "Tienes el plan Pro.",
    planFree: "Tienes el plan gratuito.",
    upgradePrompt: "Se requiere Pro para exportar informes.",
    exportReady: (format) =>
      `Tu exportación ${format.toUpperCase()} está lista.`,
  },
};

export function pickCopy(locale: string | undefined): Copy {
  if (locale && locale in catalog) return catalog[locale as SupportedLocale];
  return catalog["en-US"];
}
