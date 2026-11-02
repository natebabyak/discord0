import {
  createClient,
  interactionsFeature,
  modalsFeature,
} from "discord0";
export const app = createClient({
  features: { interactions: interactionsFeature(), modals: modalsFeature() },
});
