// @ts-expect-error Custom feature creation is not part of the public API.
export { defineFeature as publicDefineFeature } from "../src";
// @ts-expect-error REST is core and has no feature factory.
export { restFeature } from "../src";
// @ts-expect-error Autocomplete is included with commands and has no feature factory.
export { autocompleteFeature } from "../src";
// @ts-expect-error Filesystem loading is outside the serverless API.
export { commandLoadingFeature } from "../src";
// @ts-expect-error Syncing commands is a standalone utility.
export { commandSyncFeature } from "../src";
// @ts-expect-error Rate limiting is built in and has no feature factory.
export { rateLimitsFeature } from "../src";
// @ts-expect-error Persistent Gateway connections are outside the serverless API.
export { Gateway, gatewayFeature, GatewayIntentBits } from "../src";
// @ts-expect-error The deployment host owns HTTP serving.
export { type RunningServer, serve, serverFeature } from "../src";
// @ts-expect-error Commands must be imported explicitly.
export { createCommandLoader } from "../src";
import type { InteractionHandlerOptions } from "../src";
// @ts-expect-error Custom feature contracts are not part of the core API.
export { featureContract as publicFeatureContract } from "../src/client";
import { createClient } from "../src/client/create-client";
import { clientFeatures } from "../src/features/client-features";
import { commandsFeature } from "../src/features/commands-feature";
import { defineFeature } from "../src/features/define";
import { httpFeature } from "../src/features/http-feature";
import { interactionsFeature } from "../src/features/interactions-feature";
import { tasksFeature } from "../src/features/tasks-feature";
import type { AnyFeature } from "../src/features/types";

export function featureTypeContracts() {
  const core = createClient({ features: {} });
  void core.shutdown();
  void core.rest.GET("/users/@me");
  // @ts-expect-error Tasks were not selected.
  core.runTask("digest");
  // @ts-expect-error Feature selections are objects rather than arrays.
  createClient({ features: [] });
  // @ts-expect-error The feature helper also rejects arrays.
  clientFeatures([tasksFeature()]);

  // @ts-expect-error Interactions were not selected.
  void core.router;
  // @ts-expect-error The mandatory limiter is internal to REST.
  void core.rateLimits;
  void core.rest.POST("/channels/{channel_id}/messages", {
    params: { path: { channel_id: "1" } },
    // @ts-expect-error Core REST payload inference is preserved.
    body: { content: 123 },
  });

  const features = clientFeatures({ jobs: tasksFeature() });
  const jobs = createClient({ features });
  void jobs.runTask("digest");
  jobs.features.jobs.name satisfies "tasks";
  // @ts-expect-error Selected features are readonly snapshots.
  jobs.features.jobs = tasksFeature();
  // @ts-expect-error Unselected keys are absent.
  void jobs.features.commands;
  // @ts-expect-error HTTP was not selected.
  jobs.fetch(new Request("https://example.com"));

  createClient({
    // @ts-expect-error Commands still require interactions.
    features: { commands: commandsFeature() },
  });
  clientFeatures({ interactions: interactionsFeature() });

  const dependency = defineFeature({
    name: "counter",
    create: () => ({ count: 1 }),
  });
  const custom = defineFeature({
    name: "custom",
    requires: [dependency],
    create: ({ rest, count }) => ({
      getUser: () => rest.GET("/users/@me"),
      getCount: () => count,
    }),
  });
  const app = createClient({ features: { dependency, custom } });
  void app.getUser();
  void app.getCount();
  createClient({
    // @ts-expect-error Custom feature dependencies are checked too.
    features: { custom },
  });

  const incompatible = defineFeature({
    name: "counter",
    create: () => ({ count: "wrong" }),
  });
  createClient({
    // @ts-expect-error A matching feature name must satisfy the API contract.
    features: { dependency: incompatible, custom },
  });

  const observer = defineFeature({
    name: "observer",
    optional: [dependency],
    create: ({ count }) => ({ getOptionalCount: () => count }),
  });
  createClient({ features: { observer } });
  createClient({
    // @ts-expect-error Selected optional dependencies must satisfy their contract.
    features: { dependency: incompatible, observer },
  });

  const http = createClient({
    features: {
      interactions: interactionsFeature(),
      commands: commandsFeature(),
      http: httpFeature(),
    },
  });
  void http.fetch(new Request("https://example.com"));
  // @ts-expect-error The host owns the HTTP listener.
  http.startServer();
  // @ts-expect-error Gateway sessions are outside the serverless API.
  http.startGateway();
  // @ts-expect-error HTTP interactions return their initial response inline.
  http.router.handle({});
  // @ts-expect-error Commands must be imported explicitly.
  http.loadCommands("commands");
  // @ts-expect-error Syncing is a standalone utility.
  http.syncCommands();
  // @ts-expect-error Component routing is not selected.
  http.component("id", () => {});
  // @ts-expect-error Modal routing is not selected.
  http.modal("id", () => {});
  createClient({ features: {}, rest: { maxRetries: 2, offsetMs: 25 } });
  createClient({ features: {}, rest: core.rest });

  const endpointOptions: InteractionHandlerOptions = {
    publicKey: "public-key",
    // @ts-expect-error The deployment host configures listener ports.
    port: 3000,
  };
  void endpointOptions;

  const key = Symbol("tasks");
  const symbolApp = createClient({ features: { [key]: tasksFeature() } });
  symbolApp.features[key].name satisfies "tasks";
  void symbolApp.runTask("digest");

  const dynamic: Record<string, AnyFeature> = {};
  const unknown = createClient({ features: dynamic });
  void unknown.rest.GET("/users/@me");
  // @ts-expect-error A widened dynamic collection cannot guarantee optional APIs.
  unknown.runTask("digest");
}
