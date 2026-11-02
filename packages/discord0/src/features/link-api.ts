/** Forward API state as well as methods/getters, including later mutations. */
export function linkAPI(
  target: object,
  source: object,
  keys: readonly PropertyKey[] = Reflect.ownKeys(source),
): void {
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(source, key);
    if (!descriptor) continue;
    Object.defineProperty(target, key, {
      enumerable: descriptor.enumerable,
      configurable: true,
      get: () => Reflect.get(source, key, target),
      set: descriptor.set
        ? (value: unknown) => {
            descriptor.set?.call(target, value);
          }
        : descriptor.writable
          ? (value: unknown) => {
              Reflect.set(source, key, value);
            }
          : undefined,
    });
  }
}
