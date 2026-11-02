import { FeatureError } from "../features/feature-error";
import { linkAPI } from "../features/link-api";
import { resolveFeatures } from "../features/resolve-features";
import type { Client, ClientOptions, FeatureInput } from "../features/types";
import { createREST } from "../rest/create-rest";

/** The core provides REST without interaction or task implementations. */
export function createClient<const Input extends FeatureInput>(
  options: ClientOptions<Input>,
): Client<Input> {
  const { selected, ordered } = resolveFeatures(options.features);
  const cleanup: (() => void | Promise<void>)[] = [];
  let stopping: Promise<void> | undefined;
  const restOptions = options.rest;
  const client = {
    features: selected,
    rest:
      restOptions && "GET" in restOptions
        ? restOptions
        : createREST({
            ...restOptions,
            token:
              restOptions?.token ??
              globalThis.process?.env.DISCORD_BOT_TOKEN ??
              globalThis.process?.env.BOT_TOKEN ??
              globalThis.process?.env.DISCORD_TOKEN,
          }),
    shutdown(): Promise<void> {
      stopping ??= (async () => {
        const errors: unknown[] = [];
        for (const stop of [...cleanup].reverse()) {
          try {
            await stop();
          } catch (error) {
            errors.push(error);
          }
        }
        if (errors.length)
          throw new AggregateError(errors, "Feature cleanup failed");
      })().finally(() => {
        stopping = undefined;
      });
      return stopping;
    },
  };
  const keysByFeature = new Map<string, readonly PropertyKey[]>();
  for (const feature of ordered) {
    const context = {
      rest: client.rest,
      onShutdown(callback: () => void | Promise<void>) {
        cleanup.push(callback);
      },
    };
    for (const dependency of [...feature.requires, ...feature.optional]) {
      const keys = keysByFeature.get(dependency.name);
      if (keys) linkAPI(context, client, keys);
    }
    const api = feature.create(context);
    if (typeof api !== "object" || api === null)
      throw new FeatureError(`${feature.name} must return an API object`);
    if (
      Object.getPrototypeOf(api) !== Object.prototype &&
      Object.getPrototypeOf(api) !== null
    )
      throw new FeatureError(`${feature.name} must return a plain API object`);
    const keys = Reflect.ownKeys(api);
    for (const key of keys) {
      if (key === "onShutdown" || Object.hasOwn(client, key))
        throw new FeatureError(
          `Feature API collision: ${String(key)} (${feature.name})`,
        );
    }
    linkAPI(client, api, keys);
    keysByFeature.set(feature.name, keys);
  }
  // Factories and their dependency contracts establish the statically selected API.
  return client as Client<Input>;
}
