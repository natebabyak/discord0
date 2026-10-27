import type { InteractionDispatcher } from "../../interactions/interaction-dispatcher";
import { featureContract } from "../define-feature";

export interface InteractionsFeatureAPI {
  readonly router: InteractionDispatcher;
}
export const interactionsContract = featureContract<
  "interactions",
  InteractionsFeatureAPI
>("interactions");
