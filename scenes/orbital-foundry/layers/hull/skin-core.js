//
import * as C from '../../models/core.js';

export const STRIDE = 64;
//
export const G = {
  SHELL: 0,
  SHIELD: 1,
  BLANKET: 2,
  RAD: 3,
  FRAME: 4,
  BARE: 5,
  PIPE: 6,
  DARK: 7,
  PRIMER: 8,
  ACCENT: 9,
  LOWER: 10,
  GOLD: 11,
  EDGE: 12,
  LINE: 13,
};
export const GDEF = [
  ['paint-white', 'shell', [0.8, 0.8, 0.8]],
  ['paint-white', 'shield', [0.88, 0.88, 0.87]],
  ['mli-cloth', 'blanket', [0.92, 0.92, 0.9]],
  ['paint-white', 'radbank', [0.9, 0.9, 0.92]],
  ['paint-grey', 'frame', [1.3, 1.3, 1.3]],
  ['anodised', 'bare', [0.95, 0.95, 0.95]],
  ['anodised', 'pipe', [1, 1, 1]],
  ['paint-grey', 'recess', [0.5, 0.5, 0.5]],
  ['paint-grey', 'primer', [1.4, 1.4, 1.38]],
  ['paint-safety', 'mark', [1, 1, 1]],
  ['paint-grey', 'lower', [1.1, 1.1, 1.12]],
  ['anodised-gold', 'rail', [1, 1, 1]],
  ['paint-white', 'edge', [0.8, 0.8, 0.8]],
  ['anodised-gold', 'line', [0.8, 0.6, 0.4]],
];

export function core(K, H, clear) {
  const { b, lod } = K,
    { E, A, surf, open, NCOL, NB, per, iBay1 } = H;
  const TAU = Math.PI * 2,
    R = per / TAU;
  const S = (c) => A(c) * R; //
  const colAt = (s) => {
    let q = s;
    const s0 = S(0);
    q = s0 + ((((q - s0) % per) + per) % per);
    let c = 0;
    while (c < NCOL - 1 && S(c + 1) <= q) c++;
    return c;
  };
  //
  const NT = 4096,
    tab = new Float64Array((NT + 1) * 4),
    s00 = S(0);
  for (let i = 0; i <= NT; i++) {
    const a = (s00 + (i / NT) * per) / R,
      p = surf(0, a),
      n = H.nrm(a);
    tab.set([p[1], p[2], n[1], n[2]], i * 4);
  }
  const look = (s) => {
    let f = (s - s00) / per;
    f -= Math.floor(f);
    f *= NT;
    const i = Math.min(NT - 1, f | 0),
      t = f - i,
      o = i * 4;
    return [
      tab[o] + (tab[o + 4] - tab[o]) * t,
      tab[o + 1] + (tab[o + 5] - tab[o + 1]) * t,
      tab[o + 2] + (tab[o + 6] - tab[o + 2]) * t,
      tab[o + 3] + (tab[o + 7] - tab[o + 3]) * t,
    ];
  };
  const P = (x, s, h = 0) => {
    const q = look(s);
    return [x, q[0] + q[2] * h, q[1] + q[3] * h];
  };
  const N = (s) => {
    const q = look(s);
    return [0, q[2], q[3]];
  };
  const T = (s) => {
    const q = look(s);
    return [0, -q[3], q[2]];
  };
  const buf = GDEF.map(() => ({ v: [], t: [], k: [] }));
  const vert = (g, p, n, u, v, e) => {
    const B = buf[g];
    B.v.push(p, n, u, v, e);
    return B.v.length / 5 - 1;
  };
  const tri = (g, a, c, d) => {
    const B = buf[g],
      p = B.v[a * 5],
      q = B.v[c * 5],
      r = B.v[d * 5],
      n = B.v[a * 5 + 1];
    const ux = q[0] - p[0],
      uy = q[1] - p[1],
      uz = q[2] - p[2],
      vx = r[0] - p[0],
      vy = r[1] - p[1],
      vz = r[2] - p[2];
    if ((uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] >= 0) B.t.push(a, c, d);
    else B.t.push(a, d, c);
  };
  const quad = (g, a, c, d, e) => {
    tri(g, a, c, d);
    tri(g, a, d, e);
  };
  //
  const face = (g, p, q, r, s2, n, e = 0.5) => {
    const l = C.dist(p, q),
      m = C.dist(p, s2);
    quad(
      g,
      vert(g, p, n, 2, 2, e),
      vert(g, q, n, 2 + Math.min(l, 50), 2, e),
      vert(g, r, n, 2 + Math.min(l, 50), 2 + Math.min(m, 50), e),
      vert(g, s2, n, 2, 2 + Math.min(m, 50), e),
    );
  };
  const faceOut = (g, p, q, r, s2, ref, e) => {
    let n = C.cross(C.sub(r, p), C.sub(s2, q));
    const l = Math.hypot(...n);
    if (l < 1e-9) return;
    n = C.mul(n, 1 / l);
    if (C.dot(n, C.sub(C.mix(p, r, 0.5), ref)) < 0) n = C.mul(n, -1);
    face(g, p, q, r, s2, n, e);
  };
  const rnd = C.rng(20261);
  const seg = lod === 0 ? 3.4 : lod === 1 ? 4.5 : 8;
  //
  function panel(g, x0, x1, s0, s1, h, o = {}) {
    const L = x1 - x0,
      W = s1 - s0;
    if (L < 0.15 || W < 0.15) return;
    if (L > 40) {
      const m = (x0 + x1) / 2;
      panel(g, x0, m, s0, s1, h, o);
      panel(g, m, x1, s0, s1, h, o);
      return;
    }
    if (W > 40) {
      const m = (s0 + s1) / 2;
      panel(g, x0, x1, s0, m, h, o);
      panel(g, x0, x1, m, s1, h, o);
      return;
    }
    const kl = Math.max(1, Math.round(L * 2)),
      kw = Math.max(1, Math.round(W * 2)),
      tag = o.tag || 0;
    const u0 = kl * STRIDE + 4,
      v0 = (kw + 96 * tag) * STRIDE + 4,
      su = kl / 2 / L,
      sv = kw / 2 / W;
    const e = 1 + Math.floor(rnd() * 31) * 2 + Math.min(0.99, Math.max(0, o.age ?? 0.3)) * 1.8;
    const ch = lod === 0 ? Math.min(o.ch ?? 0.08, L * 0.2, W * 0.2) : 0;
    const d = o.d ?? 0.3,
      side = o.side ?? g;
    const nv = Math.max(1, Math.ceil(W / (o.seg || seg)));
    const tl = o.tilt ?? 0,
      tx = (rnd() - 0.5) * tl,
      ts = (rnd() - 0.5) * tl;
    const xa = x0 + ch,
      xb = x1 - ch,
      sa = s0 + ch,
      sb = s1 - ch;
    const nrm = (s) => {
      const n = N(s),
        t = T(s);
      return [tx, n[1] + t[1] * ts, n[2] + t[2] * ts];
    };
    const U = (x) => u0 + (x - x0) * su,
      V = (s) => v0 + (s - s0) * sv;
    let pa, pb;
    for (let j = 0; j <= nv; j++) {
      const s = sa + ((sb - sa) * j) / nv,
        n = nrm(s),
        a = vert(g, P(xa, s, h), n, U(xa), V(s), e),
        c = vert(g, P(xb, s, h), n, U(xb), V(s), e);
      if (j) quad(g, pa, pb, c, a);
      pa = a;
      pb = c;
    }
    if (d <= 0) return;
    const ref = P((x0 + x1) / 2, (s0 + s1) / 2, h - 50);
    const hc = h - ch,
      lo = h - d,
      se = e;
    for (let j = 0; j < nv; j++) {
      const f0 = j / nv,
        f1 = (j + 1) / nv,
        i0 = sa + (sb - sa) * f0,
        i1 = sa + (sb - sa) * f1,
        o0 = s0 + W * f0,
        o1 = s0 + W * f1;
      for (const [xi, xo, sg] of [
        [xa, x0, -1],
        [xb, x1, 1],
      ]) {
        if (ch) faceOut(g, P(xi, i0, h), P(xi, i1, h), P(xo, o1, hc), P(xo, o0, hc), ref, se);
        face(side, P(xo, o0, hc), P(xo, o1, hc), P(xo, o1, lo), P(xo, o0, lo), [sg, 0, 0], se);
      }
    }
    for (const [si, so, sg] of [
      [sa, s0, -1],
      [sb, s1, 1],
    ]) {
      if (ch) faceOut(g, P(xa, si, h), P(xb, si, h), P(x1, so, hc), P(x0, so, hc), ref, se);
      face(side, P(x0, so, hc), P(x1, so, hc), P(x1, so, lo), P(x0, so, lo), C.mul(T(so), sg), se);
    }
  }
  //
  function pillow(g, x0, x1, s0, s1, h, rise, o = {}) {
    if (lod) return panel(g, x0, x1, s0, s1, h + rise * 0.6, { ...o, d: rise + 0.2 });
    const L = x1 - x0,
      W = s1 - s0,
      kl = Math.max(1, Math.round(L * 2)),
      kw = Math.max(1, Math.round(W * 2));
    const u0 = kl * STRIDE + 4,
      v0 = (kw + 96 * (o.tag || 0)) * STRIDE + 4,
      e = 1 + Math.floor(rnd() * 31) * 2 + (o.age ?? 0.3) * 1.8;
    const F = [0, 0.07, 0.25, 0.75, 0.93, 1],
      Z = [0, 0.72, 1, 1, 0.72, 0],
      id = [];
    for (let j = 0; j < 6; j++)
      for (let i = 0; i < 6; i++) {
        const z = rise * Math.min(Z[i], Z[j]),
          s = s0 + W * F[j],
          n = N(s),
          t = T(s);
        const gx = (i < 3 ? -1 : 1) * [0.6, 0.3, 0.05, 0.05, 0.3, 0.6][i],
          gs = (j < 3 ? -1 : 1) * [0.6, 0.3, 0.05, 0.05, 0.3, 0.6][j];
        id.push(
          vert(
            g,
            P(x0 + L * F[i], s, h + z),
            [gx, n[1] + t[1] * gs, n[2] + t[2] * gs],
            u0 + (F[i] * kl) / 2,
            v0 + (F[j] * kw) / 2,
            e,
          ),
        );
      }
    for (let j = 0; j < 5; j++)
      for (let i = 0; i < 5; i++) {
        const a = j * 6 + i;
        quad(g, id[a], id[a + 1], id[a + 7], id[a + 6]);
      }
  }
  //
  function fair(g, x0, x1, s0, s1, h, rx, rs, o = {}) {
    panel(g, x0 + rx, x1 - rx, s0 + rs, s1 - rs, h, { d: 0, ch: 0, ...o });
    const ref = P((x0 + x1) / 2, (s0 + s1) / 2, -60),
      lo = o.lo ?? -0.1,
      nv = Math.max(1, Math.ceil((s1 - s0) / seg));
    for (let j = 0; j < nv; j++) {
      const f0 = j / nv,
        f1 = (j + 1) / nv,
        i0 = s0 + rs + (s1 - s0 - 2 * rs) * f0,
        i1 = s0 + rs + (s1 - s0 - 2 * rs) * f1,
        a0 = s0 + (s1 - s0) * f0,
        a1 = s0 + (s1 - s0) * f1;
      faceOut(g, P(x0 + rx, i0, h), P(x0 + rx, i1, h), P(x0, a1, lo), P(x0, a0, lo), ref);
      faceOut(g, P(x1 - rx, i0, h), P(x1 - rx, i1, h), P(x1, a1, lo), P(x1, a0, lo), ref);
    }
    faceOut(g, P(x0 + rx, s0 + rs, h), P(x1 - rx, s0 + rs, h), P(x1, s0, lo), P(x0, s0, lo), ref);
    faceOut(g, P(x0 + rx, s1 - rs, h), P(x1 - rx, s1 - rs, h), P(x1, s1, lo), P(x0, s1, lo), ref);
  }
  //
  function sheet(g, x0, x1, s0, s1, h, back = false) {
    const nv = Math.max(1, Math.ceil((s1 - s0) / (seg * 1.3)));
    let pa, pb;
    for (let j = 0; j <= nv; j++) {
      const s = s0 + ((s1 - s0) * j) / nv,
        n = back ? C.mul(N(s), -1) : N(s);
      const a = vert(g, P(x0, s, h), n, x0 + 400, s + 400, 0.5),
        c = vert(g, P(x1, s, h), n, x1 + 400, s + 400, 0.5);
      if (j) quad(g, pa, pb, c, a);
      pa = a;
      pb = c;
    }
  }
  const wallX = (g, x, s0, s1, h0, h1, sg) => {
    const nv = Math.max(1, Math.ceil((s1 - s0) / seg));
    for (let j = 0; j < nv; j++) {
      const a = s0 + ((s1 - s0) * j) / nv,
        c = s0 + ((s1 - s0) * (j + 1)) / nv;
      face(g, P(x, a, h1), P(x, c, h1), P(x, c, h0), P(x, a, h0), [sg, 0, 0]);
    }
  };
  const wallS = (g, s, x0, x1, h0, h1, sg) =>
    face(g, P(x0, s, h1), P(x1, s, h1), P(x1, s, h0), P(x0, s, h0), C.mul(T(s), sg));
  //
  function pipe(g, x0, x1, s, h, r) {
    const n = lod ? 5 : 8,
      c0 = P(x0, s, h),
      c1 = P(x1, s, h),
      nn = N(s),
      t = T(s);
    let pa, pb;
    for (let i = 0; i <= n; i++) {
      const a = ((i + 0.5) / n) * TAU,
        ca = Math.cos(a),
        sa = Math.sin(a),
        d = [0, nn[1] * ca + t[1] * sa, nn[2] * ca + t[2] * sa];
      const A1 = vert(g, C.madd(c0, d, r), d, 2, 2 + i * 0.3, 0.5),
        B1 = vert(g, C.madd(c1, d, r), d, 2 + Math.min(50, x1 - x0), 2 + i * 0.3, 0.5);
      if (i) quad(g, pa, pb, B1, A1);
      pa = A1;
      pb = B1;
    }
  }
  const kit = (g, fn) => buf[g].k.push(fn);
  const box = (g, x, s, h, hx, hs, hh, bev) => {
    const c = P(x, s, h),
      n = N(s);
    kit(g, () => K.obox(c, [1, 0, 0], n, hx, hh, hs, bev && !lod ? K.CH : undefined));
  };
  const rod = (g, p, q, r, S2) => kit(g, () => K.rod(p, q, r, S2 || K.C6, r, false));
  const disc = (g, x, s, h0, h1, r, r1 = r) => {
    const p = P(x, s, h0),
      q = P(x, s, h1);
    kit(g, () => K.rod(p, q, r, r > 0.8 ? K.C12 : K.C8, r1, true));
  };
  //
  const keep = []; //
  const hold = (c, x0, x1, half) => {
    const s = S(c);
    keep.push([x0, x1, s - half, s + half]);
  };
  const belts = [];
  const gal = (c, xa, xb, rows = 2) => {
    let x = xa + 1,
      end = x;
    for (let g = Math.round(c); ; g++) {
      const w = [8, 5, 11, 6][g % 4] * 1.3;
      if (x + w > xb) break;
      end = x + w;
      x += w + [3, 7, 2.5][g % 3];
    }
    if (end > xa + 1) {
      hold(c, xa + 0.3, end + 0.7, (rows - 1) * 1.5 + 0.8);
      belts.push(keep[keep.length - 1]);
    }
  };
  for (const c of [1.5, 13.8, 17.3, 4.4]) gal(c, E[iBay1] + 4, E[NB] - 3);
  for (const c of [10.5, 13.4]) gal(c, E[2], E[iBay1] - 4);
  gal(6.4, C.mix(E[1], E[iBay1], 0.6), E[iBay1] - 4, 2);
  gal(0.9, C.mix(E[open[1][1]], E[iBay1], 0.45), E[iBay1] - 2, 1);
  gal(2.5, E[0] + 2, E[1] - 2, 1);
  const mid = (i) => (E[i] + E[i + 1]) / 2;
  for (const c of [2.5, 14.2])
    hold(c, mid(iBay1 + 1) - 4.4, mid(iBay1 + 1) + 4.4, 0.3 * (S(Math.floor(c) + 1) - S(Math.floor(c))) + 1.2);
  for (const [c, i] of [
    [8.4, 5],
    [8.4, 6],
    [9.5, 6],
    [9.5, 10],
  ])
    hold(c, mid(i) - 6, mid(i) + 7, 2);
  for (const [c, i] of [
    [16.4, iBay1 - 1],
    [14.3, 4],
    [14.3, 5],
    [16.5, open[16][1] + 1],
    [5.75, 2],
  ])
    hold(c, mid(i) - 2.8, mid(i) + 2.8, 3);
  for (const [c, f, m] of [
    [0.45, 0.83, 6],
    [5.5, 0.72, 5],
    [1.7, 0.9, 4],
    [15.4, 0.55, 7],
    [6.3, 0.3, 5],
    [12.6, 0.6, 6],
  ]) {
    const xa = C.mix(E[1], E[NB], f);
    hold(c, xa - 0.5, xa + m * 1.5 + 0.3, 0.9);
  }
  hold(5.9, E[2] - 0.5, E[iBay1] - 1.5, 0.6);
  hold(6.08, mid(4) - 2.2, mid(4) + 2.2, 2.2);
  hold(6.08, mid(iBay1 - 3) - 2.2, mid(iBay1 - 3) + 2.2, 2.2);
  const r0 = open[1][1];
  if (r0 < iBay1) {
    hold(1.4, E[r0] + 1.5, E[iBay1] - 1.5, 0.6);
    const hx = E[r0 + 1 < iBay1 ? r0 + 1 : r0] + 5;
    hold(1.62, hx - 2.2, hx + 2.2, 2.2);
  }
  hold(13.1, E[2], E[iBay1] - 3.5, 0.6);
  hold(12.1, E[2], E[iBay1] - 3.5, 0.6);
  for (const x of [E[5], E[iBay1 - 3]]) hold(12.9, x - 2.2, x + 2.2, 2.2);
  hold(13.3, mid(iBay1) - 2.2, mid(iBay1) + 2.2, 2.2);
  for (const c of [6.0, 9.6]) hold(c, E[2] - 4, E[2] + 4, 4.5);
  const hits = (x0, x1, s0, s1) => keep.filter((k) => k[0] < x1 && k[1] > x0 && k[2] < s1 && k[3] > s0);
  const free = (x0, x1, s0, s1) => !keep.some((k) => k[0] < x1 && k[1] > x0 && k[2] < s1 && k[3] > s0);
  //
  function cut(r) {
    let out = [r];
    for (const k of hits(...r)) {
      const nx = [];
      for (const [a, c, d, e] of out) {
        if (!(k[0] < c && k[1] > a && k[2] < e && k[3] > d)) {
          nx.push([a, c, d, e]);
          continue;
        }
        const m0 = Math.max(d, k[2]),
          m1 = Math.min(e, k[3]);
        if (m0 - d > 0.5) nx.push([a, c, d, m0]);
        if (e - m1 > 0.5) nx.push([a, c, m1, e]);
        if (k[0] - a > 0.5) nx.push([a, k[0], m0, m1]);
        if (c - k[1] > 0.5) nx.push([k[1], c, m0, m1]);
      }
      out = nx;
    }
    return out;
  }
  //
  const welds = [];
  for (const c of [15, 16, 17, 0, 1, 2, 3, 4]) welds.push([E[open[c][1]], S(c + 0.5)]);
  for (const f of [0.2, 0.45, 0.75, 0.9]) welds.push([C.mix(E[1], E[iBay1], f), S(5)]);
  const topOpen = (i) => {
    let c = 0;
    while (c > -5 && i < iBay1 && !H.full(i, c - 1)) c--;
    return c;
  };
  for (const i of [open[15][1], open[16][1], open[17][1], open[17][1] + 1]) welds.push([mid(i), S(topOpen(i))]);
  const nearWeld = (x0, x1, s0, s1, m = 5) =>
    welds.some(([x, s]) => [s, s + per, s - per].some((q) => x > x0 - m && x < x1 + m && q > s0 - m && q < s1 + m));
  //
  const runs = (c) => {
    const [o0, o1] = open[c];
    return o1 > o0
      ? [
          [E[0], E[o0], 0, 0, o0],
          [E[o1], E[NB], 1, o1, NB],
        ]
      : [[E[0], E[NB], 0, 0, NB]];
  };
  //
  const stations = (x0, x1, sub = 1) => {
    const o = [x0];
    for (let i = 0; i < NB; i++)
      for (let k = 1; k <= sub; k++) {
        const x = C.mix(E[i], E[i + 1], k / sub);
        if (x > o[o.length - 1] + 1.5 && x < x1 - 1.5) o.push(x);
      }
    o.push(x1);
    return o;
  };
  function flush(draws) {
    const r = b.r;
    let q = 0.137;
    b.r = () => (q = (q + 0.618034) % 1);
    const prev = b.def;
    buf.forEach((B, g) => {
      if (!B.t.length && !B.k.length) return;
      const [fin, nm, tint] = GDEF[g];
      b.mat(fin, { name: 'hsk-' + g + '-' + nm, tint, age: 0.3, keep: true });
      const p = b._part(2, [0, 0]),
        base = b.ID.length;
      for (let i = 0; i < B.v.length; i += 5) b._v(B.v[i], B.v[i + 1], B.v[i + 2], B.v[i + 3], B.v[i + 4]);
      for (let i = 0; i < B.t.length; i += 3) b._t(base + B.t[i], base + B.t[i + 1], base + B.t[i + 2]);
      if (B.k.length) {
        b.mat(fin, { name: 'hsk-' + g + '-' + nm + 'k', tint, age: 0.3, keep: true });
        const v0 = b.ID.length;
        B.k.forEach((f) => f());
        for (let i = v0; i < b.ID.length; i++) {
          b.U[i * 2] = 2 + Math.min(50, Math.abs(b.U[i * 2]));
          b.U[i * 2 + 1] = 2 + Math.min(50, Math.abs(b.U[i * 2 + 1]));
          b.E[i] = 0.5;
        }
        for (let i = p.id + 1; i < b.parts.length; i++) b.parts[i].flags |= 2;
      }
    });
    b.def = prev;
    b.r = r;
    for (let i = 0; i < draws; i++) b.r();
  }
  return {
    K,
    H,
    b,
    lod,
    E,
    NB,
    NCOL,
    iBay1,
    open,
    per,
    S,
    P,
    N,
    T,
    colAt,
    rnd,
    panel,
    pillow,
    fair,
    sheet,
    wallX,
    wallS,
    pipe,
    box,
    rod,
    disc,
    kit,
    face,
    faceOut,
    keep,
    belts,
    hold,
    hits,
    free,
    cut,
    welds,
    nearWeld,
    runs,
    stations,
    flush,
    clear,
    vert,
    quad,
  };
}
