import { encode, decode, classOf } from './occl-shade.js';

export function plain(hook) {
  return {
    ...hook,
    async prepare(parts, ctx) {
      const r = ctx?.engine?.occl?.resp?.get('leaf');
      if (!r || !r.wrap) return hook.prepare(parts, ctx);
      const R = r.R,
        N = 1024;
      const dec = R.cls.map((c) => Float32Array.from({ length: N + 1 }, (_, i) => c.toC(c.fromU(decode(i / N)))));
      const enc = R.cls.map((c) => Float32Array.from({ length: N + 1 }, (_, i) => encode(c.toU(c.log(i / N)))));
      const conv = (g, T) => {
        const C = g.color.slice(),
          E = g.extra;
        for (let i = 0, n = C.length >> 2; i < n; i++) {
          const a = C[i * 4 + 3];
          C[i * 4 + 3] = T[classOf(E, i)][(Math.min(1, Math.max(0, a)) * N + 0.5) | 0];
        }
        return C;
      };
      const back = new Map(),
        fwd = new Map(),
        mine = new Map(),
        had = new Set(parts);
      const seen = parts.map((p) => {
        const g = p.geometry;
        if (!p.occlCoded || p.mat !== 'leaf' || p.gen !== 'understory' || p.material || !g?.color || !g.extra) return p;
        let C = fwd.get(g.color);
        if (!C) {
          C = conv(g, dec);
          fwd.set(g.color, C);
          back.set(C, g.color);
        }
        const q = { ...p, geometry: { ...g, color: C } };
        mine.set(q, p);
        return q;
      });
      const out = (await hook.prepare(seen, ctx)) || seen;
      return out.map((p) => {
        if (mine.has(p)) return mine.get(p);
        if (had.has(p)) return p;
        const g = p.geometry;
        if (!g?.color) return p;
        if (back.has(g.color)) return { ...p, geometry: { ...g, color: back.get(g.color) } };
        if (p.mat === 'leaf' && !p.material && g.extra && !p.rig && !p.skin && !g.skin && !p.far) {
          g.color = conv(g, enc);
          p.occlCoded = 1;
          return p;
        }
        return p;
      });
    },
  };
}

export function coded(hook) {
  return {
    ...hook,
    async prepare(parts, ctx) {
      const r = ctx?.engine?.occl?.resp?.get('leaf'),
        had = new Set(parts);
      const out = (await hook.prepare(parts, ctx)) || parts;
      if (!r || !r.wrap) return out;
      return out.map((p) => (had.has(p) || p.occlCoded || p.mat !== 'leaf' ? p : { ...p, occlCoded: 1 }));
    },
  };
}
