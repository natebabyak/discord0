import type { BaseRESTOptions, DiscordREST } from "../../rest/types";
import { featureContract } from "../define-feature";

export interface RestFeatureAPI {
  readonly rest: DiscordREST;
}
export type RestFeatureOptions = Omit<BaseRESTOptions, "scheduler">;
export const restContract = featureContract<"rest", RestFeatureAPI>("rest");
