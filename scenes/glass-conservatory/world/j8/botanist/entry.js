export function entry(slot, hooks = {}) {
  const host = () => import('./host.js');
  return {
    dlod: false,
    ...(hooks.run
      ? { run: async (K) => (await host()).runHook(K, slot), ahead: async (E, slots) => (await host()).ahead(E, slots) }
      : {}),
    event: async (E) => (await host()).eventHook(E, slot),
  };
}
