import {
  createClient,
  gatewayFeature,
  interactionsFeature,
  restFeature,
} from "discord0";
export const app = createClient({
  features: [restFeature(), interactionsFeature(), gatewayFeature()],
});
