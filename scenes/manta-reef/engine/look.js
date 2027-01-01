export function createLook(onChange) {
  const defs = new Map(),
    vals = new Map();
  const clampV = (p, v) => Math.min(p.max, Math.max(p.min, v));
  const apply = (d, v) => {
    vals.set(d.name, v);
    if (v === d.base && d.reset) d.reset();
    else d.set(v);
  };
  const api = {
    get params() {
      return [...defs.values()].map(({ name, about = '', min, max, default: def, log = false, owner }) => ({
        name,
        about,
        min,
        max,
        default: def,
        log: !!log,
        owner,
      }));
    },
    add(list, owner) {
      for (const p of list || []) {
        if (!p || !p.name || typeof p.set !== 'function' || !(p.max > p.min) || !Number.isFinite(p.default)) {
          console.warn('bad look parameter', p && p.name);
          continue;
        }
        defs.set(p.name, { owner, ...p, base: p.default });
        vals.set(p.name, p.default);
      }
    },
    bake(values) {
      const unknown = [];
      for (const k in values || {}) {
        const d = defs.get(k);
        if (!d) {
          unknown.push(k);
          continue;
        }
        d.default = clampV(d, Number(values[k]));
        apply(d, d.default);
      }
      return unknown;
    },
    get() {
      return Object.fromEntries(vals);
    },
    set(values) {
      let changed = false;
      for (const k in values || {}) {
        const d = defs.get(k),
          v = Number(values[k]);
        if (!d || !Number.isFinite(v)) continue;
        const c = clampV(d, v);
        if (c !== vals.get(k)) {
          apply(d, c);
          changed = true;
        }
      }
      if (changed) onChange?.();
      return api.get();
    },
    reset() {
      for (const d of defs.values()) if (vals.get(d.name) !== d.default) apply(d, d.default);
      onChange?.();
      return api.get();
    },
    changed() {
      return Object.fromEntries(
        [...defs.values()].filter((d) => vals.get(d.name) !== d.base).map((d) => [d.name, vals.get(d.name)]),
      );
    },
    mountOptions() {
      return { look: api.changed() };
    },
  };
  return api;
}
