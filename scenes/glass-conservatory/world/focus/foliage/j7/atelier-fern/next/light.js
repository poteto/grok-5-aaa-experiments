import { classOf } from '../../../skin/occl-shade.js';

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const q10 = (v) => (clamp(v) * 1024 + 0.5) | 0;
const q6 = (l, n) => (clamp(l / 6 + 0.5) * n + 0.5) | 0;
const kept = new Map();

function tables(r) {
  if (r.fernTabs) return r.fernTabs;
  const mk = (n, f) => r.R.cls.map((c) => Float32Array.from({ length: n + 1 }, (_, i) => f(c, i / n)));
  return (r.fernTabs = {
    dec: mk(1024, (c, x) => c.fromU((x - 0.5) * 5)),
    log: mk(1024, (c, x) => c.log(x)),
    enc: mk(2048, (c, x) => clamp(c.toU((x - 0.5) * 6) / 5 + 0.5)),
    plain: mk(1024, (c, x) => c.toC((x - 0.5) * 6)),
    back: mk(1024, (c, x) => clamp(c.toU(c.log(x)) / 5 + 0.5)),
  });
}

const fake = {
  full: false,
  of: () => null,
  at: (g, v) => (g.color[v * 4 + 3] - 0.85) * 1.8,
  inst: () => 0,
  toPlain: (l) => clamp(0.85 + l / 1.8),
  fromPlain: (c) => (c - 0.85) * 1.8,
  pack(p, L) {
    const C = p.geometry.color;
    for (let i = 0; i < L.length; i++) C[i * 4 + 3] = clamp(0.85 + L[i] / 1.8);
  },
};

export function exposure(engine) {
  const r = engine?.occl?.resp?.get('leaf');
  if (!r?.wrap) return fake;
  const T = tables(r),
    by = new Map();
  for (const p of engine.atSwap?.was || engine.fernWas || []) {
    const g = p?.geometry;
    if (p?.occlCoded && g?.color) {
      by.set(g.position, g.color);
      by.set(g.uv, g.color);
      by.set(g.extra, g.color);
    }
  }
  const c1 = r.R.cls[1];
  return {
    full: true,
    of(p) {
      const g = p.geometry,
        E = g.extra;
      let C = p.occlCoded ? by.get(g.position) || by.get(g.uv) || by.get(g.extra) : null;
      if (C && C.length !== g.color.length) C = null;
      const src = C || g.color,
        tab = C ? T.dec : T.log;
      return (v) => tab[classOf(E, v)][q10(src[v * 4 + 3])];
    },
    inst: (w) => (w ? c1.fromU(w) : 0),
    toPlain: (l) => T.plain[1][q6(l, 1024)],
    fromPlain: (c) => T.log[1][q10(c)],
    pack(p, L) {
      const g = p.geometry,
        C = g.color,
        E = g.extra,
        n = C.length >> 2,
        full = new Float32Array(n),
        want = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const k = classOf(E, i),
          pl = T.plain[k][q6(L[i], 1024)];
        C[i * 4 + 3] = pl;
        full[i] = T.enc[k][q6(L[i], 2048)];
        want[i] = T.back[k][q10(pl)];
      }
      kept.set(g.position, { full, want });
    },
    code: (l, E, i) => T.enc[classOf(E, i)][q6(l, 2048)],
  };
}

export function restore(p, o) {
  const g = o?.geometry,
    K = g && kept.get(g.position);
  if (!K || !p.occlCoded || !g.color || g.color.length >> 2 !== K.full.length) return o;
  const C = g.color.slice();
  for (let i = 0; i < K.full.length; i++) C[i * 4 + 3] = clamp(K.full[i] + (C[i * 4 + 3] - K.want[i]));
  o.geometry = { ...g, color: C };
  return o;
}

export function hrForget() {
  kept.clear();
}
