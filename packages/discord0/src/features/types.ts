declare const featureTypes: unique symbol;

/** A dependency describes an API without importing its implementation. */
export interface FeatureContract<
  Name extends string = string,
  API extends object = object,
> {
  readonly name: Name;
  readonly [featureTypes]?: { readonly api: API };
}

export type FeatureAPI<Feature> =
  Feature extends FeatureContract<string, infer API> ? API : never;
type UnionToIntersection<Union> = (
  Union extends unknown ? (value: Union) => void : never
) extends (value: infer Intersection) => void
  ? Intersection
  : never;
export type FeatureAPIs<Features> = [Features] extends [never]
  ? object
  : UnionToIntersection<FeatureAPI<Features>>;

export interface FeatureLifecycle {
  onShutdown(cleanup: () => void | Promise<void>): void;
}

export type FeatureContext<
  Required extends readonly FeatureContract[],
  Optional extends readonly FeatureContract[],
> = FeatureLifecycle &
  FeatureAPIs<Required[number]> &
  Partial<FeatureAPIs<Optional[number]>>;

export interface Feature<
  Name extends string = string,
  API extends object = object,
  Required extends readonly FeatureContract[] = readonly FeatureContract[],
  Optional extends readonly FeatureContract[] = readonly FeatureContract[],
  Conflicts extends readonly string[] = readonly string[],
> extends FeatureContract<Name, API> {
  readonly requires: Required;
  readonly optional: Optional;
  readonly conflicts: Conflicts;
  create(context: FeatureContext<Required, Optional>): API;
}

export type AnyFeature = Feature;
export type FeatureInput =
  readonly AnyFeature[] | Readonly<Record<string, AnyFeature>>;
export type SelectedFeatures<Input extends FeatureInput> =
  Input extends readonly AnyFeature[] ? Input[number] : Input[keyof Input];

type CheckDependency<Dependency extends FeatureContract, Selected> =
  Extract<Selected, { readonly name: Dependency["name"] }> extends infer Match
    ? [Match] extends [never]
      ? `Missing feature: ${Dependency["name"]}`
      : FeatureAPI<Match> extends FeatureAPI<Dependency>
        ? never
        : `Incompatible feature: ${Dependency["name"]}`
    : never;
type DependencyIssues<Selected, All = Selected> = Selected extends AnyFeature
  ? Selected["requires"][number] extends infer Dependency
    ? Dependency extends FeatureContract
      ? CheckDependency<Dependency, All>
      : never
    : never
  : never;

type OptionalIssues<Selected, All = Selected> = Selected extends AnyFeature
  ? Selected["optional"][number] extends infer Dependency
    ? Dependency extends FeatureContract
      ? [Extract<All, { readonly name: Dependency["name"] }>] extends [never]
        ? never
        : CheckDependency<Dependency, All>
      : never
    : never
  : never;
type ConflictIssues<Selected, All = Selected> = Selected extends AnyFeature
  ? Extract<
      Selected["conflicts"][number],
      Extract<All, FeatureContract>["name"]
    > extends infer Name
    ? Name extends string
      ? `Conflicting feature: ${Name}`
      : never
    : never
  : never;
type FeatureIssues<Input extends FeatureInput> =
  string extends SelectedFeatures<Input>["name"]
    ? never
    : | DependencyIssues<SelectedFeatures<Input>>
      | OptionalIssues<SelectedFeatures<Input>>
      | ConflictIssues<SelectedFeatures<Input>>;

export type ValidateFeatures<Input extends FeatureInput> = [
  FeatureIssues<Input>,
] extends [never]
  ? unknown
  : { readonly __featureError: FeatureIssues<Input> };

export interface ClientCore<Names extends string = string> {
  readonly features: readonly Names[];
  shutdown(): Promise<void>;
}

/** Widened/dynamic collections cannot promise that any optional API is present. */
type GuaranteedAPIs<Input extends FeatureInput> =
  Input extends readonly AnyFeature[]
    ? number extends Input["length"]
      ? object
      : FeatureAPIs<Input[number]>
    : string extends keyof Input
      ? object
      : FeatureAPIs<Input[keyof Input]>;

export type Client<Input extends FeatureInput = readonly []> =
  Input extends unknown
    ? ClientCore<SelectedFeatures<Input>["name"]> & GuaranteedAPIs<Input>
    : never;

export interface ClientOptions<Input extends FeatureInput = readonly []> {
  features: Input & ValidateFeatures<Input>;
}
