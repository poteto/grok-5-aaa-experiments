import { rng } from '../../core/mesh.js';

const TAU = Math.PI * 2;

export const STRAND_COL = [
  [0.62, 0.47, 0.26],
  [0.58, 0.42, 0.22],
  [0.66, 0.52, 0.31],
  [0.55, 0.39, 0.2],
  [0.6, 0.45, 0.25],
  [0.64, 0.46, 0.22],
];

function n1(R) {
  const T = Array.from({ length: 64 }, () => R() * 2 - 1);
  return (x) => {
    const i = Math.floor(x),
      f = x - i,
      g = f * f * (3 - 2 * f);
    return T[i & 63] + (T[(i + 1) & 63] - T[i & 63]) * g;
  };
}

export function strandGeo(G, F, b, base, o = {}) {
  if (b.kind !== 0 || b.rails !== 1 || b.n < 2) return false;
  const opt = (o.geo && o.geo.strand) || {},
    vary = opt.vary ?? 1;
  const R = rng(7 + Math.floor(b.seed * 1e6) + b.i0 * 13);
  const lvl = o.coarse ? 2 : o.lod ? 1 : 0;
  const m = b.n,
    f0 = base + b.i0,
    len = b.len;
  const S = lvl === 0 ? (o.sub ?? 2) : 1,
    step = lvl === 2 ? (opt.castStep ?? 2) : lvl === 1 ? (opt.step ?? 1) : 1;
  const NS0 = lvl === 0 ? (o.sides ?? 6) : lvl === 1 ? (opt.sides ?? 4) : 3;
  const cols = (o.col && o.col.noodle) || STRAND_COL;
  const ch = (i) => F.char[b.i0 + i] / 255,
    sc = (i) => (F.sauce ? F.sauce[b.i0 + i] : 0.5);
  const k = R.r(0.9, 1.1),
    col = cols[R.i(cols.length)].map((c) => c * k);
  const g = () => (R() + R() + R() - 1.5) * 1.15;
  const rad = b.rad * (o.thick ?? 0.75) * Math.exp(Math.max(-0.45, Math.min(0.45, g() * 0.22 * vary)));
  const kindS = R(),
    flat = kindS < 0.12 * vary ? R.r(0.62, 0.75) : R.r(0.82, 0.97),
    sq = kindS < 0.12 * vary ? 0.75 : 0.92;
  const wide = 1 / Math.sqrt(flat);
  const tw = R() * TAU,
    twist = R.r(-8, 8);
  const all = (m - 1) * S;
  const short = len < 0.06;
  const twins = short
    ? 0
    : Math.floor(
        (lvl === 2 ? (opt.castTwins ?? 0) : lvl === 1 ? (opt.liveTwins ?? o.twins ?? 0) : (o.twins ?? 0)) + R(),
      ) + (F.tails && F.tails.has(b.i0) && lvl < 2 ? 1 : 0);
  const loose = opt.loose ?? 1;
  const J = [];
  for (let j = 0; j <= all; j += step) J.push(j / S);
  if (J[J.length - 1] < m - 1) J.push(m - 1);
  for (let w = 0; w <= twins; w++) {
    const wob = n1(R),
      wob2 = n1(R),
      wob3 = n1(R),
      ph = R() * 40;
    const NS = w ? (lvl === 0 ? Math.min(NS0, 5) : 3) : NS0,
      grow = (NS <= 3 ? 1.25 : NS < 6 ? 1.1 : 1) * (lvl === 2 ? (opt.castGrow ?? 1.3) : 1);
    let j0 = 0,
      j1 = J.length - 1;
    if (w) {
      const c0 = Math.floor(J.length * R.r(0, 0.3)),
        c1 = Math.floor(J.length * R.r(0, 0.3));
      j0 = c0;
      j1 -= c1;
      if (j1 - j0 < 3) {
        j0 = 0;
        j1 = J.length - 1;
      }
    }
    const cc = w ? (R() < 0.6 ? col : cols[R.i(cols.length)]).map((c) => c * R.r(0.92, 1.06)) : col;
    const sd = w ? b.seed * 0.6 + 0.4 * R() : b.seed,
      rk = w ? R.r(0.8, 1.08) : 1,
      oa0 = R() * TAU,
      amp = rad * R.r(1.7, 2.1),
      wander = loose * rad * R.r(1.5, 4.5);
    const peel = R.r(0.5, 3) * (opt.peel ?? 1),
      wf = R.r(-3, 3);
    const torn0 = R() < 0.5,
      torn1 = R() < 0.5,
      crimp = (opt.crimp ?? 1) * (R() < 0.4 * vary ? rad * R.r(0.5, 1.1) : rad * 0.25),
      cf = R.r(110, 200);
    const v0 = G.nv,
      span = J[j1] - J[j0];
    const L = [];
    if (lvl < 2) L.push([J[j0], torn0 ? 0.55 : 0.2, -rad * (torn0 ? 0.3 : 0.8), -1.6]);
    for (let j = j0; j <= j1; j++) L.push([J[j], 1, 0, 0]);
    if (lvl < 2) L.push([J[j1], torn1 ? 0.55 : 0.2, rad * (torn1 ? 0.3 : 0.8), 1.6]);
    for (const [jj, rs, ext, tilt] of L) {
      const i = Math.min(m - 2, Math.floor(jj)),
        s = jj - i,
        u = jj / (m - 1),
        d = u * len;
      const e = (jj - J[j0]) / span,
        e2 = Math.abs(e * 2 - 1);
      let ox = crimp * Math.sin(d * cf + ph) * (0.6 + 0.4 * wob2(d * 20)),
        oy = crimp * 0.5 * Math.sin(d * cf * 0.8 + ph * 2);
      if (w) {
        const oa = oa0 + u * wf + 1.4 * wob2(d * 10 + 9),
          away = Math.max(0, wob3(d * 11 + 20) + 0.25),
          orad = amp * (1 + peel * e2 ** 3) + wander * away * away * 1.6;
        ox += Math.cos(oa) * orad;
        oy += Math.sin(oa) * orad;
      }
      const endk = (e < 0.5 ? torn0 : torn1) ? 1 - 0.12 * e2 ** 12 : 1 - 0.3 * e2 ** 10;
      const r = rad * rk * (1 + vary * (0.14 * wob(d * 18 + ph) + 0.07 * wob(d * 60 + ph))) * endk * rs * grow;
      const fl = flat * (1 + 0.1 * vary * wob2(d * 15 + 3));
      const c = ch(i) * (1 - s) + ch(i + 1) * s,
        sv = sc(i) * (1 - s) + sc(i + 1) * s;
      const rot = tw + d * twist * 5;
      for (let q = 0; q <= NS; q++) {
        const a = (q / NS) * TAU,
          c0 = Math.cos(a),
          s0 = Math.sin(a),
          ca = Math.sign(c0) * Math.abs(c0) ** sq,
          sa = Math.sign(s0) * Math.abs(s0) ** sq;
        const x = ca * r * wide,
          y = sa * r * wide * fl,
          cr = Math.cos(rot),
          sr = Math.sin(rot),
          nx = c0,
          ny = s0 / fl;
        G.vert(
          ox + x * cr - y * sr,
          oy + x * sr + y * cr,
          ext,
          f0 + i,
          nx * cr - ny * sr,
          nx * sr + ny * cr,
          tilt,
          f0 + i + 1,
          d,
          (q / NS) * TAU * rad,
          s,
          0,
          cc,
          c,
          u,
          q / NS,
          sd,
          sv,
        );
      }
    }
    for (let j = 0; j < L.length - 1; j++)
      for (let q = 0; q < NS; q++) {
        const a = v0 + j * (NS + 1) + q;
        G.quad(a, a + 1, a + NS + 2, a + NS + 1);
      }
  }
  return true;
}
