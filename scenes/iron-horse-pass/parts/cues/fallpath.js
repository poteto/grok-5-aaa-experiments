import { clamp, mix, sm } from './site.js';
export const NP = 64;
export const VT = 52;
export const V0 = 3;
export const NC = 128,
  C0 = -720,
  CS = 8;
export const GX = 32,
  GS = 24,
  GC = 8,
  X0 = -124,
  S0 = -40;
const lc = (a) => a + Math.log(1 + Math.exp(-2 * a)) - Math.LN2;
const T0 = (vt) => (vt / 9.81) * Math.atanh(V0 / vt);
export const fallY = (t, vt = VT) => {
  const a0 = (9.81 * T0(vt)) / vt;
  return ((vt * vt) / 9.81) * (lc(a0 + (9.81 * t) / vt) - lc(a0));
};
export const fallT = (y, vt = VT) => {
  const a0 = (9.81 * T0(vt)) / vt,
    a = (y * 9.81) / (vt * vt) + lc(a0);
  return (vt / 9.81) * Math.acosh(Math.exp(a)) - T0(vt);
};
export function trace(S, lip0, d0, drop, o = {}) {
  const dl = Math.hypot(d0[0], d0[1]) || 1,
    d = [d0[0] / dl, d0[1] / dl],
    side = [-d[1], d[0]],
    W = o.width || 10;
  let lip = lip0.slice();
  const at = (s, x) => [lip[0] + d[0] * s + side[0] * x, lip[2] + d[1] * s + side[1] * x];
  const G = (s, x = 0) => {
    const p = at(s, x);
    return S.H(p[0], p[1]);
  };
  let s0 = -40;
  const g0 = G(s0);
  if (g0 > lip0[1] - 15 && G(60) < lip0[1] - drop * 0.5) {
    while (s0 < 40 && G(s0 + 4) - G(s0) > -5) s0 += 1;
    if (s0 < 40 && Math.abs(G(s0) - lip0[1]) < 20) {
      const p = at(s0, 0);
      lip = [p[0], G(s0) + 0.5, p[1]];
    }
  }
  const y0 = lip[1];
  let g = y0 - drop,
    sg = drop * 0.2;
  for (let q = 10; q <= drop * 0.6; q += 3) {
    const h = G(q);
    if (y0 - h > drop * 0.7 && h - G(q + 12) < 5) {
      g = Math.min(h, G(q + 8)) - 1;
      sg = q + 8;
      break;
    }
  }
  drop = clamp(y0 - g, drop * 0.7, drop);
  const ground = (s, w) => Math.max(G(s), G(s, w) - 4, G(s, -w) - 4);
  const raw = [];
  let s = 0;
  const U = o.u || 4.5,
    lim = Math.max(sg + 6, drop * 0.2);
  for (let i = 0; i < NP; i++) {
    const u = i / (NP - 1),
      y = drop * u * (0.5 + 0.5 * u),
      t = fallT(y);
    s = Math.max(s, U * 3.0 * (1 - Math.exp(-t / 3.0)));
    const clear = 1.5 + 2.5 * u;
    while (s < lim && ground(s, 2 + 4 * u) > y0 - y - clear * Math.min(1, u * 10)) s += 1;
    raw.push({ s, y: y0 - y, t, u });
  }
  let run = raw.map((r) => r.s);
  for (let it = 0; it < 10; it++) {
    const n = run.slice();
    for (let i = 1; i < NP - 1; i++) n[i] = Math.max(raw[i].s, (run[i - 1] + 2 * run[i] + run[i + 1]) / 4);
    run = n;
  }
  let t = 0;
  const P = [];
  for (let i = 0; i < NP; i++) {
    const r = raw[i];
    if (i) t += Math.max(r.t - raw[i - 1].t, (Math.hypot(raw[i - 1].y - r.y, run[i] - run[i - 1]) / VT) * 0.8);
    const q = at(run[i], 0);
    P.push({ p: [q[0], r.y, q[1]], t, u: r.u, gap: r.y - G(run[i]), s: run[i] });
  }
  for (let i = 0; i < NP; i += 4) P[i].sun = S.sun([P[i].p[0] + d[0] * 10, P[i].p[1] + 6, P[i].p[2] + d[1] * 10], 0.04);
  const F = P[NP - 1];
  F.sun = S.sun([F.p[0] + d[0] * 10, F.p[1] + 8, F.p[2] + d[1] * 10], 0.04);
  for (let i = 0; i < NP; i++)
    if (P[i].sun === undefined) {
      const a = i - (i % 4),
        b = Math.min(NP - 1, a + 4);
      P[i].sun = mix(P[a].sun, P[b].sun, (i - a) / (b - a));
    }
  const C = Array.from({ length: NC }, (_, i) => ({ s: C0 + i * CS, x: 0, y: 0, w: 0, sun: 1 }));
  const i0 = C.findIndex((c) => c.s >= 0);
  const follow = (from, step, up) => {
    let x = 0,
      top = G(C[from].s),
      end = from,
      alive = 1;
    for (let i = from; i >= 0 && i < NC; i += step) {
      const c = C[i];
      let bx = x,
        bs = 1e9;
      const far = Math.abs(c.s - C[from].s),
        R = 10;
      const bed = (s, q) => G(s, q) + 0.35 * (G(s, q - 14) + G(s, q + 14));
      for (let k = -R; k <= R; k += 2) {
        const v = bed(c.s, x + k) + 0.5 * bed(c.s + step * 24, x + k * 2) + Math.abs(k) * 0.3 + Math.abs(x + k) * 0.01;
        if (v < bs) {
          bs = v;
          bx = x + k;
        }
      }
      x = clamp(bx, -220, 220) * sm(0, 40, far);
      c.x = x;
      c.y = G(c.s, x);
      if (up ? c.y < top - 8 : c.y > top + 8) alive = 0;
      top = up ? Math.max(top, c.y) : Math.min(top, c.y);
      if (alive) end = i;
    }
    return C[end].s;
  };
  const head = follow(i0 - 1, -1, true);
  const i1 = Math.min(NC - 1, i0 + Math.ceil(F.s / CS));
  const tail = follow(i1, 1, false);
  for (let it = 0; it < 5; it++) for (let i = 1; i < NC - 1; i++) C[i].x = (C[i - 1].x + 2 * C[i].x + C[i + 1].x) / 4;
  const reach = Math.min(o.feed || 700, -head),
    out = Math.min(o.out || 260, tail - F.s);
  C.forEach((c, i) => {
    c.x += 3 * Math.sin(c.s / 45 + 1.3) * sm(10, 80, c.s < 0 ? -c.s : c.s - F.s);
    c.y = c.s > 0 && c.s <= CS ? y0 : G(c.s, c.x);
    c.w = c.s <= CS ? 1 - sm(reach * 0.6, reach, -c.s) : c.s > F.s ? 1 - sm(out * 0.5, out, c.s - F.s) : 0;
    if (i % 6 === 0) {
      const q = at(c.s, c.x);
      c.sun = S.sun([q[0], c.y + 6, q[1]], 0.04);
    }
  });
  for (let i = 0; i < NC; i++) {
    const a = i - (i % 6),
      b = Math.min(NC - 1 - ((NC - 1) % 6), a + 6);
    C[i].sun = mix(C[a].sun, C[b].sun, b > a ? (i - a) / (b - a) : 0);
  }
  const grid = new Float32Array(GX * GS);
  for (let j = 0; j < GS; j++) for (let i = 0; i < GX; i++) grid[j * GX + i] = G(S0 + j * GC, X0 + i * GC);
  return { P, d, side, W, drop, T: t, lip: P[0].p, foot: F.p, run: F.s, C, grid };
}
