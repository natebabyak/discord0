import { FeatureError } from "./feature-error";
import type { AnyFeature, FeatureInput } from "./types";

/** Validate the selection and resolve required/selected optional dependencies. */
export function resolveFeatures(input: FeatureInput): {
  selected: readonly AnyFeature[];
  ordered: readonly AnyFeature[];
} {
  if (
    typeof input !== "object" ||
    input === null ||
    (!Array.isArray(input) &&
      Object.getPrototypeOf(input) !== Object.prototype &&
      Object.getPrototypeOf(input) !== null)
  )
    throw new FeatureError("features must be an array or a plain object");
  const selected: readonly AnyFeature[] = Array.isArray(input)
    ? [...input]
    : Reflect.ownKeys(input).map((key) => Reflect.get(input, key));
  const features = new Map<string, AnyFeature>();
  for (const feature of selected) {
    if (
      !feature ||
      typeof feature.name !== "string" ||
      !feature.name ||
      typeof feature.create !== "function" ||
      !Array.isArray(feature.requires) ||
      !Array.isArray(feature.optional) ||
      !Array.isArray(feature.conflicts)
    )
      throw new FeatureError("Invalid feature definition; use defineFeature");
    if (features.has(feature.name))
      throw new FeatureError(`Duplicate feature: ${feature.name}`);
    features.set(feature.name, feature);
  }
  for (const feature of selected) {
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
  for (const feature of selected) visit(feature);

  return { selected, ordered };
}
