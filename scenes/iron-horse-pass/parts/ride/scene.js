import { simulate, axlesOf, oscillator } from './structure.js';
const G = 9.81,
  TAU = Math.PI * 2,
  RHO = 1.2;
const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export const HANG = { cable: { kgm: 1.0, d: 0.025, cd: 1.2, zeta: 0.06 } };
export function buildScene({ L, works, vehicles, front, side, wind, air }) {
  const bents = works.bents,
    truss = works.truss;
  const S = simulate({ bents, truss, axles: axlesOf(vehicles), front, side });
  const R = rng(1908),
    at = (s, l, u) => L.trackAt(s, l, u);
  const loc = (p) => {
    const [s, l] = L.trackProject(p[0], p[2]);
    return [s, l, p[1] - L.trackPos(s)[1]];
  };
  const barrel = works.anchors?.barrels?.[0],
    B = barrel ? loc(barrel) : null;
  const d = L.trackTangent(0),
    hl = Math.hypot(d[0], d[2]),
    fwd = [d[0] / hl, 0, d[2] / hl],
    right = [-d[2] / hl, 0, d[0] / hl];
  const dt = 1 / S.hz;
  const swing = (s, pos, len, zeta, kA) => {
    const f = Math.sqrt(G / len) / TAU,
      A = oscillator(f, zeta, dt),
      C = oscillator(f, zeta, dt);
    const a = new Float32Array(S.n),
      c = new Float32Array(S.n),
      p = S.postAt(s);
    let wl = 0,
      wf = 0,
      peak = 0;
    const sample = (t) => {
      const w = air ? air(pos[0], pos[1], pos[2], t) : wind;
      wl = w[0] * right[0] + w[2] * right[2];
      wf = w[0] * fwd[0] + w[2] * fwd[2];
    };
    for (let r = -600; r < 0; r++) {
      if (r % 4 === 0) sample(S.t0 + r * dt);
      const sp = Math.hypot(wl, wf);
      A.step((kA * sp * wl) / len);
      C.step((kA * sp * wf) / len);
    }
    for (let r = 0; r < S.n; r++) {
      if (r % 4 === 0) sample(S.t0 + r * dt);
      const ul = wl - A.v * len,
        uf = wf - C.v * len,
        sp = Math.hypot(ul, uf);
      A.step((-p.acc[r] + kA * sp * ul) / len);
      C.step((kA * sp * uf) / len);
      a[r] = A.x;
      c[r] = C.x;
      peak = Math.max(peak, Math.hypot(A.x, C.x));
    }
    return { s, len, f, zeta, a, c, peak };
  };
  const cables = [];
  const run = works.cableRun?.length > 1 ? works.cableRun : null;
  const hangAt = (s) => {
    const on = run?.find((h) => h.s === s);
    if (on) return on.p.slice();
    let b = null;
    for (const h of works.capHangers || [])
      if (Math.abs(h.s - s) < 1.5 && (!b || Math.abs(h.s - s) < Math.abs(b.s - s))) b = h;
    return b ? b.p.slice() : at(s, 2.08, -1.25);
  };
  const caps = bents.filter((b) => b.height > 0 && b.s < truss.s0 - 1);
  {
    const g = caps.findIndex((b, i) => i && b.s - caps[i - 1].s > 8);
    if (g > 0) caps.length = g;
  }
  if (run) caps.splice(0, caps.length, ...run.map((h) => ({ s: h.s })));
  for (let i = 0; i + 1 < caps.length; i++) {
    const s0 = caps[i].s,
      s1 = caps[i + 1].s,
      sag = 0.45 + 0.15 * R(),
      H = HANG.cable,
      A = hangAt(s0),
      E = hangAt(s1);
    cables.push({
      A,
      B: E,
      sag,
      r: H.d / 2,
      ...swing(
        (s0 + s1) / 2,
        at((s0 + s1) / 2, 2.08, -1.25 - sag),
        sag * 0.8,
        H.zeta,
        (0.5 * RHO * H.cd * H.d) / H.kgm,
      ),
    });
  }
  let water = null;
  if (barrel) {
    const r = 0.235,
      f = Math.sqrt((1.84 * G) / r) / TAU,
      o = oscillator(f, 0.03, dt),
      rip = new Float32Array(S.n),
      sl = new Float32Array(S.n);
    const sp = S.spanAt(B[0]) || S.spanAt(B[0] - 1),
      p = S.postAt(B[0]);
    let e = 0;
    for (let k = 0; k < S.n; k++) {
      e = Math.max(e * 0.985, Math.min(1, (sp ? sp.acc[k] : 0) * 0.25 + S.near(B[0], S.t0 + k * dt) / 1e6));
      rip[k] = e;
      o.step(p.acc[k] * 1.5);
      sl[k] = Math.max(-0.04, Math.min(0.04, o.x));
    }
    water = { c: [barrel[0], barrel[1] - 0.06, barrel[2]], r, f, rip, sl };
  }
  return { S, cables, water, fwd, right };
}
