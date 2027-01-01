import { specialized } from './specialize.js';

export function speedSpray(ctx, kit, gen, cls) {
  const o = ctx.options?.speedSpray,
    E = ctx.engine;
  if (o === false || o === 'off' || E.off?.has('speedSpray')) return null;
  const live = () => api.on && !E.off.has('speedSpray');
  const api = { on: true, uber: true };
  api.attach = (G) => {
    for (const c of G.chunks)
      c.grain = c.m1 > c.m0 && G.list.subarray(c.m0, c.m1).every((k) => ((k >>> 10) & 15) === cls);
  };
  api.fill = (G, A, on, n) => {
    const n0 = n;
    for (const c of on)
      if (c.grain) {
        A.set(G.list.subarray(c.m0, c.m1), n);
        n += c.m1 - c.m0;
      }
    api.nGrain = n - n0;
    for (const c of on)
      if (!c.grain) {
        A.set(G.list.subarray(c.m0, c.m1), n);
        n += c.m1 - c.m0;
      }
    return n;
  };
  api.draw = (p, uber, n, first) => {
    if (!n) return;
    if (api.nGrain && live()) {
      p.draw(4, api.nGrain, 24, first);
      if (n > api.nGrain) p.draw(4, n - api.nGrain, 16, first + api.nGrain);
      return;
    }
    p.draw(4, n, 16, first);
  };
  return api;
}
