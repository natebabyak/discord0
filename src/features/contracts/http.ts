import type { InteractionHandlerOptions } from "../../http/types";

export interface HttpFeatureAPI {
  fetch(request: Request): Promise<Response>;
}
export type HttpFeatureOptions = Omit<InteractionHandlerOptions, "publicKey"> & {
  publicKey?: string;
};
