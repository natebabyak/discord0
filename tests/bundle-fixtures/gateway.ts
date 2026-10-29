import {
  createClient,
  gatewayFeature,
  interactionsFeature,
} from "discord0";
export const app = createClient({
  features: { interactions: interactionsFeature(), gateway: gatewayFeature() },
});
