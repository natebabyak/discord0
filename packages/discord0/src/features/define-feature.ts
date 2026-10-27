import type { Feature, FeatureContext, FeatureContract } from "./types";

export function featureContract<Name extends string, API extends object>(
  name: Name,
): FeatureContract<Name, API> {
  return { name };
}

/** Define a synchronous, per-client feature factory with explicit dependencies. */
export function defineFeature<
  const Name extends string,
  API extends object,
  const Required extends readonly FeatureContract[] = readonly [],
  const Optional extends readonly FeatureContract[] = readonly [],
  const Conflicts extends readonly string[] = readonly [],
>(definition: {
  name: Name;
  requires?: Required;
  optional?: Optional;
  conflicts?: Conflicts;
  create(context: FeatureContext<Required, Optional>): API;
}): Feature<Name, API, Required, Optional, Conflicts> {
  return {
    ...definition,
    requires: definition.requires ?? [],
    optional: definition.optional ?? [],
    conflicts: definition.conflicts ?? [],
  } as Feature<Name, API, Required, Optional, Conflicts>;
}
