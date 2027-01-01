//
import { rng, TAU, clamp } from './core.js';

//
export const TYPES = {
  node: { lin: 90e3, hu: 1.0, hv: 1.22 },
  quarters: { lin: 64e3, hu: 1.0, hv: 0.94 },
  gallery: { lin: 60e3, hu: 0.95, hv: 1.15 },
  store: { lin: 80e3, hu: 1.04, hv: 1.28 },
  thermal: { lin: 60e3, hu: 0.72, hv: 0.72 },
};
const T = { q: 'quarters', g: 'gallery', s: 'store', t: 'thermal' };

//
const SPLITS = [
  'g18 q8 t12 s13 q6',
  'q7 s7 g11 t12 q7 s6 g7',
  't7 s13 q14 g10 t5 g8',
  's7 g18 q7 t12 s6 q7',
  'g12 t12 s6 q7 g6 q7 s7',
].map((s) => s.split(' ').map((w) => [T[w[0]], +w.slice(1)]));

export function layout(R, r, ns, seed) {
  const scale = (r / 12) ** 2,
    span = TAU / ns,
    circ = TAU * R;
  const nodeA = clamp(30 * Math.sqrt(r / 12) * Math.sqrt(R / 170), 0, (circ / ns) * 0.25) / R;
  const free = span - nodeA;
  const rnd = rng(seed * 31 + 7);
  //
  const opt = [];
  for (let k = 0; k < ns; k++) {
    const O = [];
    opt.push(O);
    for (let ti = 0; ti < SPLITS.length; ti++)
      for (let rot = 0; rot < SPLITS[ti].length * 2; rot++) {
        let L = SPLITS[ti].slice();
        if (rot % 2) L.reverse();
        const sh = rot >> 1;
        L = [...L.slice(sh), ...L.slice(0, sh)];
        let a = k * span + nodeA / 2,
          x = 0,
          z = 0;
        for (const [type, w] of L) {
          const da = (free * w) / 57,
            h = da / 2,
            c = a + h,
            wt = (TYPES[type].lin * scale * da * R * R * Math.sin(h)) / h;
          x += wt * Math.cos(c);
          z += wt * Math.sin(c);
          a += da;
        }
        O.push({ ti, L, x, z, rot: Math.min(rot, 2) });
      }
  }
  const total = (SPLITS[0].reduce((s, [t, w]) => s + TYPES[t].lin * w, 0) / 57) * scale * free * R * ns * R;
  let best = null;
  for (let it = 0; it < 40; it++) {
    const order = SPLITS.map((_, i) => [rnd(), i])
      .sort((p, q) => p[0] - q[0])
      .map((p) => p[1]);
    const pool = opt.map((O, k) => O.filter((o) => o.ti === order[k % order.length]));
    const pick = pool.map((P) => P[Math.floor(rnd() * P.length)]);
    for (let pass = 0; pass < 6; pass++)
      for (let k = 0; k < ns; k++) {
        let x = 0,
          z = 0;
        pick.forEach((o, j) => {
          if (j !== k) {
            x += o.x;
            z += o.z;
          }
        });
        //
        const cost = (o) => Math.hypot(x + o.x, z + o.z) + o.rot * total * 0.0002;
        pick[k] = pool[k].reduce((p, q) => (cost(q) < cost(p) ? q : p));
      }
    const x = pick.reduce((s, o) => s + o.x, 0),
      z = pick.reduce((s, o) => s + o.z, 0),
      e = Math.hypot(x, z) / total;
    if (!best || e < best.e) best = { e, pick, x, z };
  }
  const mods = [];
  for (let k = 0; k < ns; k++) {
    mods.push({ type: 'node', a0: k * span - nodeA / 2, a1: k * span + nodeA / 2, span: k, seed: rnd() });
    let a = k * span + nodeA / 2;
    for (const [type, w] of best.pick[k].L) {
      //
      const da = (free * w) / 57,
        maxL = (type === 'gallery' ? 130 : type === 'store' ? 48 : 60) * Math.sqrt(r / 12);
      const n = Math.max(1, Math.ceil((da * R) / maxL)),
        ss = rnd();
      for (let i = 0; i < n; i++) {
        mods.push({ type, a0: a, a1: a + da / n, span: k, chained: i > 0, seed: ss });
        a += da / n;
      }
    }
  }
  mods.forEach((m, i) => {
    m.i = i;
    m.mass = TYPES[m.type].lin * scale * (m.a1 - m.a0) * R;
    m.var = rnd();
  });
  //
  const nodes = mods.filter((m) => m.type === 'node');
  const raw = nodes.map((m) => {
    const c = m.span * span;
    return ((-2 / ns) * (best.x * Math.cos(c) + best.z * Math.sin(c))) / R;
  });
  const lo = Math.min(...raw),
    cap = (80e3 * scale * R) / 170;
  nodes.forEach((m, k) => {
    m.ballast = raw[k] - lo + cap;
  });
  return { mods, rawOffset: best.e * R, mass: mods.reduce((s, m) => s + m.mass + (m.ballast || 0), 0) };
}
