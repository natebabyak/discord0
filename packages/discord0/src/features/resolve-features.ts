import { FeatureError } from "./feature-error";
import type { AnyFeature, FeatureInput } from "./types";

/** Validate the selection and resolve required/selected optional dependencies. */
export function resolveFeatures(input: FeatureInput): {
  selected: FeatureInput;
  ordered: readonly AnyFeature[];
} {
  if (
    typeof input !== "object" ||
    input === null ||
    Array.isArray(input) ||
    (Object.getPrototypeOf(input) !== Object.prototype &&
      Object.getPrototypeOf(input) !== null)
  )
    throw new FeatureError("features must be a plain object");
  const entries = Reflect.ownKeys(input).map(
    (key) => [key, Reflect.get(input, key)] as const,
  );
  const selected: FeatureInput = Object.freeze(Object.fromEntries(entries));
  const values: readonly AnyFeature[] = entries.map(([, feature]) => feature);
  const features = new Map<string, AnyFeature>();
  for (const feature of values) {
    if (
      !feature ||
      typeof feature.name !== "string" ||
      !feature.name ||
      typeof feature.create !== "function" ||
      !Array.isArray(feature.requires) ||
      !Array.isArray(feature.optional) ||
      !Array.isArray(feature.conflicts)
    )
      throw new FeatureError("Invalid feature definition");
    if (features.has(feature.name))
      throw new FeatureError(`Duplicate feature: ${feature.name}`);
    features.set(feature.name, feature);
  }
  for (const feature of values) {
    for (const required of feature.requires)
      if (!features.has(required.name))
        throw new FeatureError(
          `${feature.name} requires feature: ${required.name}`,
        );
    for (const name of feature.conflicts)
      if (features.has(name))
        throw new FeatureError(
          `Conflicting features: ${feature.name} and ${name}`,
        );
  }

  // Resolve the complete graph before running any feature factory.
  const ordered: AnyFeature[] = [];
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (feature: AnyFeature): void => {
    if (visited.has(feature.name)) return;
    if (visiting.has(feature.name))
      throw new FeatureError(`Cyclic feature dependency: ${feature.name}`);
    visiting.add(feature.name);
    for (const dependency of [...feature.requires, ...feature.optional]) {
      const selected = features.get(dependency.name);
      if (selected) visit(selected);
    }
    visiting.delete(feature.name);
    visited.add(feature.name);
    ordered.push(feature);
  };
  for (const feature of values) visit(feature);

  return { selected, ordered };
}
