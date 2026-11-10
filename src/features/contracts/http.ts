import type {
  AppExecutionContext,
  InteractionHandlerOptions,
} from "../../http/types";

export interface HttpFeatureAPI {
  fetch(request: Request, execution?: AppExecutionContext): Promise<Response>;
}
export type HttpFeatureOptions = Omit<
  InteractionHandlerOptions,
  "publicKey"
> & {
  publicKey?: string;
};
