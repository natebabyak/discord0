import {
  createClient,
  interactionsFeature,
  modalsFeature,
  restFeature,
} from "discord0";
export const app = createClient({
  features: [restFeature(), interactionsFeature(), modalsFeature()],
});
