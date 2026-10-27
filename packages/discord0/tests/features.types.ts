// @ts-expect-error Custom feature creation is not part of the public API.
import { defineFeature as publicDefineFeature } from "../src";
// @ts-expect-error Custom feature contracts are not part of the core API.
import { featureContract as publicFeatureContract } from "../src/client";
import { createClient } from "../src/client/create-client";
import { clientFeatures } from "../src/features/client-features";
import { commandsFeature } from "../src/features/commands-feature";
import { defineFeature } from "../src/features/define";
import { gatewayFeature } from "../src/features/gateway-feature";
import { httpFeature } from "../src/features/http-feature";
import { interactionsFeature } from "../src/features/interactions-feature";
import { rateLimitsFeature } from "../src/features/rate-limits-feature";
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
  void rest.rest.POST("/channels/{channel_id}/messages", {
    params: { path: { channel_id: "1" } },
    // @ts-expect-error REST payload inference is preserved inside the feature API.
    body: { content: 123 },
  });

  const jobs = createClient({
    features: clientFeatures({ tasks: tasksFeature(), rest: restFeature() }),
  });
  void jobs.runTask("digest");
  // @ts-expect-error HTTP was not selected.
  jobs.fetch(new Request("https://example.com"));

  createClient({
    // @ts-expect-error Tasks require the rest feature.
    features: [tasksFeature()],
  });
  createClient({
    // @ts-expect-error Every required dependency is checked, even when REST is present.
    features: [restFeature(), commandsFeature()],
  });
  // @ts-expect-error Interactions require the rest feature.
  clientFeatures({ interactions: interactionsFeature() });

  const dependency = restFeature();
  const custom = defineFeature({
    name: "custom",
    requires: [dependency],
    create: ({ rest }) => ({ getUser: () => rest.GET("/users/@me") }),
  });
  const app = createClient({ features: [dependency, custom] });
  void app.getUser();
  createClient({
    // @ts-expect-error Custom feature dependencies are checked too.
    features: [custom],
  });

  const http = createClient({
    features: [
      restFeature(),
      interactionsFeature(),
      commandsFeature(),
      httpFeature(),
    ],
  });
  void http.fetch(new Request("https://example.com"));
  // @ts-expect-error A Bun listener requires serverFeature, not just HTTP.
  http.startServer();
  // @ts-expect-error Command file loading is separate from execution.
  http.loadCommands("commands");
  // @ts-expect-error Sync must be explicitly selected.
  http.syncCommands();
  // @ts-expect-error Component routing is not selected.
  http.component("id", () => {});
  // @ts-expect-error Modal routing is not selected.
  http.modal("id", () => {});
  createClient({
    // @ts-expect-error HTTP and Gateway are mutually exclusive transports.
    features: [
      restFeature(),
      interactionsFeature(),
      httpFeature(),
      gatewayFeature(),
    ],
  });
  const badRest = defineFeature({
    name: "rest",
    create: () => ({ rest: 123 }),
  });
  createClient({
    // @ts-expect-error A matching feature name must satisfy the API contract.
    features: [badRest, tasksFeature()],
  });
  const badLimits = defineFeature({
    name: "rateLimits",
    create: () => ({ rateLimits: "invalid" }),
  });
  createClient({
    // @ts-expect-error Selected optional dependencies must have compatible APIs.
    features: [restFeature(), badLimits],
  });
  const limited = createClient({
    features: [restFeature(), rateLimitsFeature()],
  });
  void limited.rateLimits.request;

  const dynamic: AnyFeature[] = [];
  const unknown = createClient({ features: dynamic });
  // @ts-expect-error A widened dynamic collection cannot guarantee optional APIs.
  unknown.rest;
}
