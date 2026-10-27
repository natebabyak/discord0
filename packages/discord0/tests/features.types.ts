import { createClient } from "../src/client/create-client";
import { clientFeatures } from "../src/features/client-features";
import { defineFeature } from "../src/features/define-feature";
import { interactionsFeature } from "../src/features/interactions-feature";
import { restFeature } from "../src/features/rest-feature";
import { tasksFeature } from "../src/features/tasks-feature";
import type { AnyFeature } from "../src/features/types";

export function featureTypeContracts() {
  const core = createClient({ features: [] });
  void core.shutdown();
  // @ts-expect-error REST was not selected.
  core.rest;
  // @ts-expect-error Tasks were not selected.
  core.runTask("digest");

  const rest = createClient({ features: [restFeature()] });
  void rest.rest.GET("/users/@me");
  // @ts-expect-error Interactions were not selected.
  rest.router;
  // @ts-expect-error Rate limiting was not selected.
  rest.rateLimits;

  const jobs = createClient({ features: clientFeatures({ tasks: tasksFeature(), rest: restFeature() }) });
  void jobs.runTask("digest");
  // @ts-expect-error HTTP was not selected.
  jobs.fetch(new Request("https://example.com"));

  // @ts-expect-error Tasks require the rest feature.
  createClient({ features: [tasksFeature()] });
  // @ts-expect-error Interactions require the rest feature.
  clientFeatures({ interactions: interactionsFeature() });

  const dependency = restFeature();
  const custom = defineFeature({ name: "custom", requires: [dependency], create: ({ rest }) => ({ getUser: () => rest.GET("/users/@me") }) });
  const app = createClient({ features: [dependency, custom] });
  void app.getUser();
  // @ts-expect-error Custom feature dependencies are checked too.
  createClient({ features: [custom] });

  const dynamic: AnyFeature[] = [];
  const unknown = createClient({ features: dynamic });
  // @ts-expect-error A widened dynamic collection cannot guarantee optional APIs.
  unknown.rest;
}
