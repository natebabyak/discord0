import type { FeatureLifecycle } from "../features/types";

export function createLifecycle(names: readonly string[]) {
  const cleanup: (() => void | Promise<void>)[] = [];
  let stopping: Promise<void> | undefined;
  const lifecycle: FeatureLifecycle = {
    onShutdown: (callback) => {
      cleanup.push(callback);
    },
  };
  const client = {
    features: Object.freeze([...names]),
    shutdown(): Promise<void> {
      stopping ??= (async () => {
        const errors: unknown[] = [];
        for (const stop of [...cleanup].reverse()) {
          try {
            await stop();
          } catch (error) {
            errors.push(error);
          }
        }
        if (errors.length)
          throw new AggregateError(errors, "Feature cleanup failed");
      })().finally(() => {
        stopping = undefined;
      });
      return stopping;
    },
  };
  return { client, lifecycle };
}
