const G = (globalThis.__foxGuard ||= { parts: [], off: new Set(), all: false });
const seen = new WeakSet();
export function guard(e, name) {
  if (!e || seen.has(e)) return;
  seen.add(e);
  const names = [...new Set([e.name, name].filter(Boolean))];
  G.parts.push(...names);
  const off = () => G.all || names.some((n) => G.off.has(n));
  const see = (ctx) => {
    const o = ctx?.options;
    if (!o) return;
    if (o.foxParts === false) G.all = true;
    for (const n of names) if (o[n] === false) G.off.add(n);
  };
  const early = e.early,
    create = e.create;
  if (early)
    e.early = function (ctx, api) {
      see(ctx);
      if (off()) return;
      return early.call(this, ctx, api);
    };
  if (create)
    e.create = function (ctx, api) {
      see(ctx);
      if (off()) return null;
      return create.call(this, ctx, api);
    };
  if (e.shader) {
    const f = e.shader;
    e.shader = function (c, l) {
      return off() ? c : f.call(this, c, l);
    };
  }
  if (e.update) {
    const f = e.update;
    e.update = function (fr, api) {
      if (!off()) return f.call(this, fr, api);
    };
  }
  if (e.snow) {
    const f = e.snow;
    e.snow = function (c, x) {
      return off() ? c : f.call(this, c, x);
    };
  }
  if (e.stages)
    for (const k in e.stages) {
      const f = e.stages[k];
      e.stages[k] = function (ctx, api) {
        see(ctx);
        return off() ? null : f.call(this, ctx, api);
      };
    }
  if (e.tune) {
    const t = e.tune;
    Object.defineProperty(e, 'tune', { configurable: true, enumerable: true, get: () => (off() ? {} : t) });
  }
}
const CFG = {};
export function lead(e, own) {
  if (CFG.options) e.options = { ...(e.options || {}), ...CFG.options };
  if (CFG.tune) e.tune = { ...(e.tune || {}), ...CFG.tune };
  const early = e.early;
  e.early = async function (ctx, api) {
    const o = ctx.options || (ctx.options = {});
    G.all = o.foxParts === false;
    G.off = new Set();
    for (const n of [...own, ...G.parts]) if (o[n] === false) G.off.add(n);
    if (G.all) for (const n of [...own, ...G.parts]) if (n !== 'foxbody') o[n] = false;
    if (CFG.gen && !G.all) {
      const g = (o.gen = { ...(o.gen || {}) });
      for (const k in CFG.gen)
        g[k] = typeof CFG.gen[k] === 'object' ? { ...CFG.gen[k], ...(g[k] || {}) } : (g[k] ?? CFG.gen[k]);
    }
    return early ? early.call(this, ctx, api) : undefined;
  };
}
