import { KIT } from './data.js';
import { plant } from './build.js';
import { growLaid, forKit } from './kinds.js';
import { clamp, mix, ss, Out, rng } from './lib.js';
import { POSED } from './posed.js';

export const EDITED = {
  'lady-arch': {
    id: 'lady',
    seed: 1,
    variant: 0,
    height: 1.1,
    ao: 1.1,
    tone: 0.03,
    colK: [0.97, 1.0, 0.88],
    fronds: {
      0: {
        len: 1.25,
        az: -3,
        lift: 6,
        roll: 1,
        bend: 0.04,
        trim: 0.92,
        nod: 0.04,
        k: [0.5, 0.6, 0.44],
        t: 0.85,
        from: 0.35,
        to: 0.75,
      },
      1: { k: [0.62, 0.7, 0.55] },
      9: { len: 0.9, k: [0.86, 0.92, 0.76] },
      4: { len: 1.0, k: [0.86, 0.92, 0.76] },
    },
  },
};

const LEVEL = [0, 1, 3];

export function growHero(h, o = {}) {
  const sp = KIT.species[h.id],
    C = KIT.crowns[sp.crowns[(h.variant ?? 0) % sp.crowns.length]];
  const C1 = h.fronds ? { ...C, fronds: C.fronds.map((f, i) => ({ ...f, ...(h.fronds[i] || {}) })) } : C;
  const lvl = o.lod ? LEVEL[Math.min(2, o.lod | 0)] : (h.detail ?? 0);
  const o1 = plant(KIT, C1, {
      seed: h.seed,
      lod: lvl,
      mid: lvl === 1 ? 18000 : 0,
      height: o.height ?? h.height,
      face: o.face,
      tone: h.tone,
      room: o.room,
      jit: 0.3,
    }),
    g = o1.geometry;
  const I = g.index;
  let t0 = 0;
  for (const [i, a, b] of o1.spans) {
    const m = h.fronds?.[i] || {};
    if (!m.k && m.t == null && h.tr == null) continue;
    const wt = (v) => {
      const u = clamp(Math.sqrt(0.25 + (2 * g.wind[v * 4]) / 0.7) - 0.5);
      return (m.from != null ? ss(m.from, m.from + 0.2, u) : 1) * (m.to != null ? 1 - ss(m.to, m.to + 0.2, u) : 1);
    };
    if (m.k)
      for (let v = a; v < b; v++) {
        const w = wt(v);
        for (let c = 0; c < 3; c++) g.color[v * 4 + c] *= mix(1, m.k[c] ?? m.k, w);
      }
    if (m.t == null && h.tr == null) continue;
    while (t0 < I.length && I[t0] < a) t0 += 3;
    const E = g.extra,
      flush = (lo, hi) => {
        const tk = mix(1, m.t ?? 1, wt(lo)) * (h.tr ?? 1);
        for (let v = lo; v <= hi; v++) if (E[v * 4] < 2) E[v * 4 + 3] = Math.min(1.2, E[v * 4 + 3] * tk);
      };
    let lo = -1,
      hi = -1;
    for (; t0 < I.length && I[t0] < b; t0 += 3) {
      const l = Math.min(I[t0], I[t0 + 1], I[t0 + 2]),
        u = Math.max(I[t0], I[t0 + 1], I[t0 + 2]);
      if (lo >= 0 && l > hi) {
        flush(lo, hi);
        lo = -1;
      }
      if (lo < 0) {
        lo = l;
        hi = u;
      } else {
        lo = Math.min(lo, l);
        hi = Math.max(hi, u);
      }
    }
    if (lo >= 0) flush(lo, hi);
  }
  const ao = h.ao ?? 1,
    ck = h.colK || [1, 1, 1],
    Cc = g.color;
  for (let i = 0; i < Cc.length; i += 4) {
    Cc[i] *= ck[0];
    Cc[i + 1] *= ck[1];
    Cc[i + 2] *= ck[2];
    Cc[i + 3] = Math.min(1, Cc[i + 3] * ao);
  }
  return g;
}

function turn(g, yaw, k = 1) {
  const c = Math.cos(yaw),
    n = Math.sin(yaw),
    P = g.position,
    N = g.normal;
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i],
      z = P[i + 2],
      a = N[i],
      d = N[i + 2];
    P[i] = (c * x + n * z) * k;
    P[i + 1] *= k;
    P[i + 2] = (-n * x + c * z) * k;
    N[i] = c * a + n * d;
    N[i + 2] = -n * a + c * d;
  }
  return g;
}

export const FIELDS = [
  'L',
  'age',
  'roll',
  'twist',
  'tone',
  'glow',
  'hue',
  'detail',
  'gain',
  'wide',
  'vee',
  'seed',
  'lead',
];
function unpack(a, more) {
  const f = { ...(more || {}) };
  FIELDS.forEach((k, i) => {
    f[k] = a[i];
  });
  f.lead = !!f.lead;
  f.pts = [];
  for (let i = FIELDS.length; i < a.length; i += 3) f.pts.push([a[i], a[i + 1], a[i + 2]]);
  return f;
}

export const HERO_IDS = Object.keys(POSED);
export const heroInfo = (id) => POSED[id];

export function growPosed(id, { lod = 1, height } = {}) {
  const H = POSED[id];
  lod = clamp(lod | 0, 0, 2);
  const k = (height ?? H.height) / H.height;
  if (EDITED[id]) {
    const fits = H.fit;
    let i = fits.length - 1;
    const g = growHero(EDITED[id], { lod, face: H.face, room: () => fits[i--] ?? 1 });
    return turn(g, H.turn, k);
  }
  const M = new Out(lod === 2 ? 4096 : 16384);
  growLaid(
    M,
    H,
    [0, 0, 0],
    H.fronds.map((f, i) => unpack(f, H.more?.[i])),
    { plant: H.plant, lod },
  );
  return turn(forKit(M.build(), rng(H.plant + 11)()), H.turn, k);
}
