import type { DiscordREST, RESTOptions } from "../rest/types";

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
> = FeatureLifecycle & { readonly rest: DiscordREST } & FeatureAPIs<
    Required[number]
  > &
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
export type FeatureInput = Readonly<Record<string, AnyFeature>>;
export type SelectedFeatures<Input extends FeatureInput> = Input[keyof Input];

type DependencyIssues<
  Dependencies,
  Selected,
  Optional extends boolean = false,
> = Dependencies extends FeatureContract
  ? Extract<
      Selected,
      { readonly name: Dependencies["name"] }
    > extends infer Match
    ? [Match] extends [never]
      ? Optional extends true
        ? never
        : `Missing feature: ${Dependencies["name"]}`
      : FeatureAPI<Match> extends FeatureAPI<Dependencies>
        ? never
        : `Incompatible feature: ${Dependencies["name"]}`
    : never
  : never;

type FeatureIssues<Selected, All = Selected> = Selected extends AnyFeature
  ?
      | DependencyIssues<Selected["requires"][number], All>
      | DependencyIssues<Selected["optional"][number], All, true>
      | `Conflicting feature: ${Extract<Selected["conflicts"][number], Extract<All, FeatureContract>["name"]>}`
  : never;

export type ValidateFeatures<Input extends FeatureInput> =
  string extends SelectedFeatures<Input>["name"]
    ? unknown
    : [FeatureIssues<SelectedFeatures<Input>>] extends [never]
      ? unknown
      : { readonly __featureError: FeatureIssues<SelectedFeatures<Input>> };

export interface ClientCore<Input extends FeatureInput = FeatureInput> {
  readonly features: Readonly<Input>;
  readonly rest: DiscordREST;
  shutdown(): Promise<void>;
}

/** Widened/dynamic collections cannot promise that any optional API is present. */
type GuaranteedAPIs<Input extends FeatureInput> = string extends keyof Input
  ? object
  : FeatureAPIs<Input[keyof Input]>;

export type Client<Input extends FeatureInput = Record<never, never>> =
  Input extends unknown ? ClientCore<Input> & GuaranteedAPIs<Input> : never;

export interface ClientOptions<
  Input extends FeatureInput = Record<never, never>,
> {
  features: Input & ValidateFeatures<Input>;
  rest?: RESTOptions | DiscordREST;
}
