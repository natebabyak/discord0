import type { ServerOptions } from "../../http/types";
import { featureContract } from "../define-feature";

export interface HttpFeatureAPI {
  fetch(request: Request): Promise<Response>;
}
export type HttpFeatureOptions = Omit<ServerOptions, "publicKey" | "port"> & {
  publicKey?: string;
};
export const httpContract = featureContract<"http", HttpFeatureAPI>("http");
