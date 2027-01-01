import { toHalf } from '../../util.js';
const hf = (h) => {
  const e = (h >> 10) & 31,
    m = h & 1023;
  return (h & 0x8000 ? -1 : 1) * (e ? (1 + m / 1024) * 2 ** (e - 15) : m * 2 ** -24);
};
const cl = (x, a, b) => (x < a ? a : x > b ? b : x),
  sat = (x) => cl(x, 0, 1);
const ss = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const KNOBS = {
  amt: 1,
  ripple: 1,
  rapids: 1,
  lace: 1,
  tail: 1,
  open: 1,
  refl: 1,
  relief: 1,
  pulse: 1,
  bub: 1,
  debug: 0,
  low: 1,
};
export const HEADN = 48;
export function layOutflow(H, D) {
  const { C, B } = H,
    P = H.shared.plunge;
  if (!P || B.layers.length < 11) return null;
  const { NX, NZ, dx, W, fr } = C;
  const A = (i) => (i + 0.5) * dx - W / 2,
    S = (j) => (j + 0.5) * dx;
  const ci = (a) => cl(Math.round((a + W / 2) / dx - 0.5), 0, NX - 1),
    cj = (s) => cl(Math.round(s / dx - 0.5), 0, NZ - 1);
  const ribW = (X, Z) => {
    let bj = 0,
      bd = 1e18;
    for (let j = 0; j < NZ; j++) {
      const d = (fr[4 * j] - X) ** 2 + (fr[4 * j + 1] - Z) ** 2;
      if (d < bd) {
        bd = d;
        bj = j;
      }
    }
    const ex = X - fr[4 * bj],
      ez = Z - fr[4 * bj + 1];
    return [ex * fr[4 * bj + 3] - ez * fr[4 * bj + 2], S(bj) + ex * fr[4 * bj + 2] + ez * fr[4 * bj + 3]];
  };
  const ribOf = (F) => (x, z) => {
    const O = F.origin,
      [fx, fz] = F.dir;
    return ribW(O[0] + fz * x + fx * z, O[2] - fx * x + fz * z);
  };
  const rib = ribOf(D);
  const wetAt = (i, j) => B.extra[4 * (j * NX + i)] > 0.05;
  const row = (j) => {
    j = cl(j, 0, NZ - 1);
    let a0 = -1,
      a1 = -1,
      n = 0,
      u = 0,
      h = 0,
      w = 0;
    for (let i = 0; i < NX; i++) {
      if (!wetAt(i, j)) continue;
      const k = j * NX + i,
        dp = B.extra[4 * k],
        sp = B.vel ? Math.hypot(B.vel[2 * k], B.vel[2 * k + 1]) : 3;
      if (a0 < 0) a0 = i;
      a1 = i;
      n++;
      h += dp;
      u += sp * dp;
      w += dp;
    }
    return n
      ? {
          lo: A(a0),
          hi: A(a1),
          c: 0.5 * (A(a0) + A(a1)),
          hw: 0.5 * (A(a1) - A(a0)),
          wid: n * dx,
          u: u / w,
          h: h / n,
          y: C.level ? C.level[j] : B.surface[j * NX + ((a0 + a1) >> 1)],
        }
      : { lo: -10, hi: 10, c: 0, hw: 10, wid: 20, u: 3, h: 2, y: 0 };
  };
  const rowS = (s) => {
    const r = [-3, 0, 3].map((o) => row(cj(s + o))),
      o = {};
    for (const k in r[0]) o[k] = (r[0][k] + r[1][k] + r[2][k]) / 3;
    return o;
  };
  const flow = D.flow || 1,
    fs = Math.sqrt(flow) * (D.opt?.reach || 1),
    calm = D.var === 'b';
  const Hf = D.H || H.frame?.H || 32,
    kS = cl(Hf / 32, 0.6, 1.4);
  const sL = rib(D.land[0], P.meta?.land?.[1] ?? D.land[1])[1];
  const sEndAll = S(NZ - 1) - 10;
  const falls = (H.falls || []).filter((f) => f.f && f.f.a * dx > sL + 10).sort((a, b) => a.f.a - b.f.a);
  const nf = H.low?.fall?.f?.a * dx > sL + 10 ? H.low.fall : falls[0],
    cf = (C.falls || []).filter((f) => f.a * dx > sL + 10 && !f.ramp).sort((a, b) => a.a - b.a)[0];
  const sLip = nf ? nf.f.a * dx : cf ? cf.a * dx : H.reach > 0 ? rib(0, H.reach)[1] : 0;
  const basin = sLip > 0 && sLip - sL < 90 && (nf ? nf.H : cf ? cf.D : 30) > 10;
  const upLen = sLip > 0 ? Math.min(sLip - sL + 2, 110) : Math.min(100, sEndAll - sL);
  let low = null;
  if (basin) {
    const L = D.low,
      rl = L ? ribOf(L) : null;
    const s0 = L ? rl(L.land[0], L.land[1])[1] : nf ? nf.landS + 3 : cf.b * dx + 5;
    const after = (C.falls || []).filter((f) => f.a * dx > s0 + 10).sort((a, b) => a.a - b.a)[0];
    const len = Math.min(165, (after ? after.a * dx - 8 : sEndAll) - s0);
    const r0 = rowS(s0 + 15);
    const src = L
      ? L.sources
          .slice()
          .sort((a, b) => b.w - a.w)
          .slice(0, 2)
          .map((q) => [...rl(q.x, q.z), q.w, q.r])
      : [
          [r0.c - 0.3 * r0.hw, s0, 1, 5],
          [r0.c + 0.4 * r0.hw, s0 + 1, 0.6, 4],
        ];
    low = { s0, len, src, r0 };
  }
  const st =
    low &&
    (C.cascade?.steps || [])
      .map((q) => q.s + C.mid)
      .filter((q) => q > low.s0 + 14 && q < low.s0 + low.len - 15)
      .sort((a, b) => a - b)[0];
  const head = new Float32Array(HEADN * 4),
    put = (t, ...v) => head.set(v, 4 * t),
    X = (a) => a + W / 2,
    Y = (s) => s - sL;
  const end = low ? low.s0 + low.len : sL + upLen;
  put(4, 1, sL, end - sL, fs);
  put(5, calm ? 1 : 0, D.loop || 6, 0, 1);
  const u0 = rowS(sL + Math.min(18, upLen * 0.4));
  put(6, 0, upLen, X(u0.c), u0.hw);
  if (low) put(7, Y(low.s0), low.len, X(low.r0.c), low.r0.hw);
  const rs = (D.sources || [])
    .slice()
    .sort((a, b) => b.w - a.w)
    .slice(0, 3);
  rs.forEach((q, i) => {
    const [a, s] = rib(q.x, q.z);
    put(8 + i, X(a), Y(s), 0.55 + 0.45 * Math.sqrt(q.w), q.r);
    const g = q.surge || [];
    put(11 + 2 * i, ...[0, 1, 2, 3].map((k) => g[k] || 0));
    put(12 + 2 * i, ...[4, 5, 6, 7].map((k) => g[k] || 0));
  });
  if (low) low.src.forEach((q, i) => put(17 + i, X(q[0]), Y(q[1]), 0.55 + 0.45 * Math.sqrt(q[2]), q[3]));
  const tl0 = basin ? Math.min(upLen * 0.8, 41 * fs * kS) : Math.min(upLen, 60 * fs * kS);
  const L8 = B.layers[8],
    col = new Float32Array(NX);
  for (let j = cj(sL + 10); j < cj(sL + Math.min(30, upLen)); j++)
    for (let i = 0; i < NX; i++) if (wetAt(i, j)) col[i] += hf(L8[4 * (j * NX + i) + 1]) * (0.5 + (S(j) - sL) / 20);
  const sm = Array.from(col, (_, i) => {
    let v = 0;
    for (let k = -4; k <= 4; k++) v += (col[cl(i + k, 0, NX - 1)] || 0) * (5 - Math.abs(k));
    return Math.abs(A(i) - u0.c) < 0.5 * u0.hw ? v : 0;
  });
  const lanes = [];
  for (let n = 0; n < 2; n++) {
    let bi = -1,
      bv = 1e-3;
    sm.forEach((v, i) => {
      if (v > bv && lanes.every((l) => Math.abs(l - A(i)) > 9)) {
        bv = v;
        bi = i;
      }
    });
    if (bi >= 0) lanes.push(A(bi));
  }
  for (const q of rs) if (lanes.length < 2) lanes.push(cl(rib(q.x, q.z)[0], u0.c - 0.6 * u0.hw, u0.c + 0.6 * u0.hw));
  const tx = (i) => X(lanes[i] ?? u0.c);
  put(19, tx(0), tl0, tx(1), calm || lanes.length < 2 ? 0 : tl0 * 0.8);
  if (low) {
    const room = st ? Math.max(16, st - low.s0 - 1) : 60;
    put(
      20,
      X(low.src[0][0]),
      Math.min(room, low.len, 40 * fs),
      X((low.src[1] || low.src[0])[0]),
      calm || !low.src[1] ? 0 : Math.min(room * 0.85, 28 * fs),
    );
  }
  const o0 = (basin ? 9 : 10) + 4 * fs * fs,
    o1 = o0 + (basin ? 12 : 16) * fs;
  put(21, o0, o1, basin ? 0.3 : 0.7, basin ? 1 : 0);
  put(46, rs.length, low ? low.src.length : 0, 0, kS);
  const info = { flow, basin, up: upLen, tail: tl0 };
  return { head, info };
}
export function writeHead(H, head, over = {}) {
  Object.entries(KNOBS).forEach(([k, d], i) => {
    head[i] = over[k] ?? (k === 'amt' ? H.param('outflow', 1) : H.param('outflow.' + k, d));
  });
  return toHalf(head);
}
