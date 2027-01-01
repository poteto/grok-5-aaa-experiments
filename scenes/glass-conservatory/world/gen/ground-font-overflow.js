import { mix, ss, nz3, Plan, run, soften, cap } from './ground-font-geo.js';
import { B, RIMK, waterR, basinSpan, angles } from './ground-font-basin.js';
export const OVERFLOW = {
  angle: -Math.atan2(0.12, 0.74) - 0.01,
  width: 0.145,
  shoulder: 0.035,
  depth: 0.008,
  slope: 0.012,
  project: 0.012,
  undercut: 0.03,
  half: 0.32,
  kind: 'sheet',
  flow: 0.86,
  steps: [],
};
export const WEEPS = [
  { id: 'weep-1', angle: 0.66, width: 0.04, depth: 0.0025, kind: 'stream', flow: 0.09, crust: 0.9 },
  { id: 'weep-2', angle: 1.02, width: 0.03, depth: 0.0015, kind: 'drip', flow: 0.05 },
];
export const overflowSpan = (O = OVERFLOW) => [O.angle - O.half, O.angle + O.half];
export function notchW(a, N) {
  const d = Math.abs(a - N.angle) * (waterR(a) + 0.05) - N.width / 2;
  return d <= 0 ? 1 : 1 - ss(0, N.shoulder ?? 0.03, d);
}
export function cutNotch(a, j, s, r, y, q, N) {
  const w = notchW(a, N),
    big = N.depth > 0.004,
    halo = 1 - ss(0, 0.12 + (B.wy - y) * 0.5, Math.abs(a - N.angle) * 0.75 - N.width / 2);
  const wet = big ? 1 : 0.7;
  if (halo > 0 && s.zone !== 'in' && s.zone !== 'under') {
    if (s.zone === 'belly') {
      q[8] = Math.max(q[8], halo * wet * (big ? 0.8 : 0.6) * ss(0.0, 0.5, s.t));
      q[7] = Math.max(
        q[7],
        N.crust
          ? N.crust * (0.4 + 0.6 * halo) * halo * 1.3 * ss(0.05, 0.5, s.t)
          : (1 - Math.abs(halo * 2 - 1)) * halo * (big ? 0.8 : 0.5) * ss(0.1, 0.6, s.t),
      );
    } else if (!(s.zone === 'rim' && s.t > 10)) {
      q[8] = Math.max(q[8], halo * wet);
      q[7] = Math.max(q[7], halo * (1 - w) * (N.crust ? 0.6 : 0.4));
    }
  }
  if (w <= 0 || s.zone === 'in' || s.zone === 'under') return [r, y];
  if (s.zone === 'belly') return [r - (N.undercut ?? 0.01) * 0.6 * w * ss(0.5, 1, s.t), y];
  const crest = B.wy - N.depth,
    t = s.t,
    P = N.project ?? 0.004,
    U = N.undercut ?? 0.008,
    sl = N.slope ?? 0.006,
    e = 0.09 + P;
  const T = {
    0: [0.03 - U, 0.866],
    1: [0.04 - U, 0.87],
    2: [0.044 - U, 0.878],
    3: [0.04 - U, 0.885],
    4: [0.042 - U, 0.893],
    5: [0.044 - U, 0.9],
    6: [0.05 - U, 0.908],
    7: [0.06 - U * 0.8, 0.914],
    8: [0.07 - U * 0.5, B.wy - N.depth - sl - 0.016],
    9: [e - 0.012, crest - sl - 0.012],
    10: [e - 0.006, crest - sl - 0.01],
    11: [e - 0.002, crest - sl - 0.006],
    12: [e, crest - sl - 0.002],
    13: [e - 0.004, crest - sl * 0.8],
    14: [e - 0.014, crest - sl * 0.55],
    15: [0.07, crest - sl * 0.3],
    16: [0.05, crest],
    17: [0.03, crest - 0.001],
    18: [0.016, crest - 0.004],
    19: [0.006, crest - 0.012],
    20: [0.0, Math.min(B.wy, crest - 0.02)],
  }[t];
  const k = big ? w : w * (t >= 9 ? 1 : 0.5);
  const worn = 0.0015 * (nz3(a * 30, 1.5, 2.5) - 0.5) * (t > 11 ? 1 : 0);
  let rr = mix(r, waterR(a) + T[0] * RIMK, k),
    yy = mix(y, T[1] - Math.abs(worn) * k, k);
  if (t < 9 && !big) {
    rr = mix(r, waterR(a) + T[0] * RIMK, k);
    yy = y;
  }
  if (t >= 9) {
    q[6] = Math.max(q[6], w);
    q[8] = Math.max(q[8], w * wet);
  }
  if (t >= 6 && t <= 9) q[5] = Math.max(q[5], 0.6 * w);
  return [rr, yy];
}
export function measureLip(N, id, count, verts) {
  const half = (N.width / 2 - 0.006) / (waterR(N.angle) + 0.05),
    used = new Set();
  const M = new Map();
  for (const p of verts) {
    if (p[1] < 0.895 || p[1] > 1) continue;
    const dz = p[2] - B.zc,
      a = Math.atan2(p[0], dz);
    if (Math.abs(a - N.angle) > half + 0.02) continue;
    const r = Math.hypot(p[0], dz);
    if (r < waterR(a) + 0.01) continue;
    const k = Math.round(a * 20000);
    let c = M.get(k);
    if (!c) M.set(k, (c = { a, top: -9, far: 0, p: null, all: [] }));
    if (p[1] > c.top) c.top = p[1];
    if (r > c.far) {
      c.far = r;
      c.p = p;
    }
    c.all.push([r, p]);
  }
  const C = [...M.values()];
  const lip = { id, kind: N.kind, flow: N.flow, pts: [], out: [], depth: [], drip: [] };
  for (let i = 0; i < count; i++) {
    const at = N.angle + mix(-half, half, i / (count - 1));
    let c = C[0];
    for (const m of C) if (Math.abs(m.a - at) < Math.abs(c.a - at)) c = m;
    if (used.has(c)) continue;
    used.add(c);
    let low = c.p;
    for (const [r, p] of c.all) if (r > c.far - 0.025 && p[1] < low[1]) low = p;
    lip.pts.push(c.p);
    lip.out.push([Math.sin(c.a), 0, Math.cos(c.a)]);
    lip.depth.push(Math.max(0, B.wy - c.top));
    lip.drip.push(low);
  }
  return lip;
}
export const vertsOf = (g, from = 0, to = g.m.n) => {
  const o = [];
  for (let i = from; i < to; i++) if (g.m.d[i * 20 + 1] > 0.895) o.push(g.pos(i));
  return o;
};
export const WEEP_SHAPE = (a, j, s, r, y, q) => {
  for (const w of WEEPS) [r, y] = cutNotch(a, j, s, r, y, q, w);
  return [r, y];
};
export function overflowSpecimens(g) {
  const v0 = g.m.n;
  buildOverflow(g);
  basinSpan(g, angles(overflowSpan()[1], B.end), WEEP_SHAPE);
  const V = vertsOf(g, v0);
  return [measureLip(OVERFLOW, 'overflow', 9, V), ...WEEPS.map((w) => measureLip(w, w.id, 3, V))];
}
export function buildOverflow(g, O = OVERFLOW) {
  const [a0, a1] = overflowSpan(O);
  basinSpan(g, angles(a0, a1, 0.014), (a, j, s, r, y, q) => cutNotch(a, j, s, r, y, q, O));
  for (const st of O.steps) {
    const P = [];
    for (let i = 0; i <= 8; i++) {
      const a = O.angle + ((i / 8 - 0.5) * st.width) / st.out;
      P.push([Math.sin(a) * st.out, B.zc + Math.cos(a) * st.out]);
    }
    P.push([Math.sin(O.angle + 0.3) * 0.1, B.zc], [Math.sin(O.angle - 0.3) * 0.1, B.zc]);
    const pl = new Plan(P, true, 0.01);
    g.stone();
    run(
      g,
      pl.span(0, pl.L, 0.06),
      soften([
        [0, st.foot ?? -0.6],
        [0, st.y - 0.03],
        [-0.01, st.y],
      ]),
    );
    cap(g, pl, st.y, -0.01);
  }
}
