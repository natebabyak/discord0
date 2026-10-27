import type { RESTOptions, DiscordREST } from "../../rest/types";
import { featureContract } from "../define";

export interface RestFeatureAPI {
  readonly rest: DiscordREST;
}
export type RestFeatureOptions = RESTOptions;
export const restContract = featureContract<"rest", RestFeatureAPI>("rest");
