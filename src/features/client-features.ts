import type { FeatureInput, ValidateFeatures } from "./types";

/** Preserve a static feature object's types when sharing a configuration. */
export function clientFeatures<const Input extends FeatureInput>(
  features: Input & ValidateFeatures<Input>,
): Input {
  return features;
}
