import { FeatureError } from "../features/feature-error";
import { linkAPI } from "../features/link-api";
import { resolveFeatures } from "../features/resolve-features";
import type { Client, ClientOptions, FeatureInput } from "../features/types";
import { createLifecycle } from "./create-lifecycle";

/** The core imports no Discord transport, command, task, or server implementation. */
export function createClient<const Input extends FeatureInput>(
  options: ClientOptions<Input>,
): Client<Input> {
  const { selected, ordered } = resolveFeatures(options.features);
  const { client, lifecycle } = createLifecycle(
    selected.map((feature) => feature.name),
  );
  const instances = new Map<string, object>();
  const reserved = new Set(["features", "shutdown", "onShutdown"]);
  for (const feature of ordered) {
    const context = { ...lifecycle };
    for (const dependency of [...feature.requires, ...feature.optional]) {
      const api = instances.get(dependency.name);
      if (api) linkAPI(context, client, Reflect.ownKeys(api));
    }
    const api = feature.create(context);
    if (typeof api !== "object" || api === null)
      throw new FeatureError(`${feature.name} must return an API object`);
    if (
      Object.getPrototypeOf(api) !== Object.prototype &&
      Object.getPrototypeOf(api) !== null
    )
      throw new FeatureError(`${feature.name} must return a plain API object`);
    for (const key of Reflect.ownKeys(api)) {
      if (
        typeof key === "string" &&
        (reserved.has(key) || Object.hasOwn(client, key))
      )
        throw new FeatureError(
          `Feature API collision: ${String(key)} (${feature.name})`,
        );
      if (typeof key === "symbol" && Object.hasOwn(client, key))
        throw new FeatureError(
          `Feature API collision: ${String(key)} (${feature.name})`,
        );
    }
    linkAPI(client, api);
    instances.set(feature.name, api);
  }
  // Factories and their dependency contracts establish the statically selected API.
  return client as Client<Input>;
}
