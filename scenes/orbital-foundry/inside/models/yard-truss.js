//
//
import {
  triangulate,
  sized,
  dot,
  neg,
  lerp,
  clamp,
  perp,
  T,
  M,
  RZ,
  S,
  basis,
  cbox,
  box,
  rod,
  tube,
  cyl,
  lathe,
  beam,
  sphere,
  add,
  sub,
  mul,
  madd,
  norm,
  cross,
  len,
  dist,
  lerp3,
  frameX,
  frameY,
  TAU,
  X,
  Y,
  Z,
} from './yard-geo.js';

//
export const TRUSS_LOD = [
  { sides: 10, nodes: 2, diagSides: 8, fittings: true },
  { sides: 6, nodes: 1, diagSides: 5, fittings: false },
  { sides: 4, nodes: 0, diagSides: 3, fittings: false },
];

//
export function member(g, a, b, r, lod, o = {}) {
  const L = TRUSS_LOD[Math.min(lod, 2)];
  if (o.square) {
    const w = r * 2;
    if (lod === 0) beam(g, a, b, w, w * (o.aspect || 1), r * 0.25, o.up || Y, !!o.caps);
    else beam(g, a, b, w, w * (o.aspect || 1), 0, o.up || Y, !!o.caps);
    return;
  }
  const sides = o.sides
    ? Math.max(3, Math.round(o.sides * (lod === 0 ? 1 : lod === 1 ? 0.6 : 0.45)))
    : o.diag
      ? L.diagSides
      : L.sides;
  //
  const rr = sides === 4 ? r * 1.08 : sides === 3 ? r * 1.15 : r;
  tube(g, [a, b], rr, sides, { caps: !!o.caps, up: o.up || null, twist: sides === 4 ? Math.PI / 4 : 0 });
}

//
export function nodeFitting(g, p, r, lod, o = {}) {
  if (lod >= 2) return;
  if (lod === 1) {
    box(g, r * 2.3, r * 2.3, r * 2.3, p);
    return;
  }
  if (o.kind === 'sphere') {
    sphere(g, r * 1.55, 10, 6, p);
    return;
  }
  cbox(g, r * 2.5, r * 2.5, r * 2.5, r * 0.45, p);
}

//
//
//
export function boxTruss(g, gn, len_, w, h, bays, o = {}) {
  const lod = o.lod || 0;
  const rl = o.rl || Math.min(w, h) * 0.045; //
  const rb = o.rb || rl * 0.72; //
  const rd = o.rd || rl * 0.6; //
  const pattern = o.pattern || 'warren';
  const faces = o.faces || [1, 1, 1, 1]; //
  const hw = w / 2,
    hh = h / 2;
  const C = [
    [hh, hw],
    [hh, -hw],
    [-hh, -hw],
    [-hh, hw],
  ]; //
  const bay = len_ / bays;
  const P = (i, c) => [i * bay, C[c][0], C[c][1]];
  const sq = !!o.square;
  const endNodes = o.endNodes ?? true;
  const nodeR = rl * (o.nodeScale || 1.25);
  const inset = lod < 2 ? nodeR * 0.9 : 0;
  //
  for (let c = 0; c < 4; c++) {
    if (o.skipLongerons) break;
    member(g, [o.longStart ?? 0, C[c][0], C[c][1]], [len_ + (o.longEnd ?? 0), C[c][0], C[c][1]], rl, lod, {
      square: sq,
      caps: o.caps,
    });
  }
  const seg = (a, b, r, diag) => {
    //
    const d = sub(b, a),
      l = len(d);
    if (l < 1e-5) return;
    const u = mul(d, 1 / l);
    const k = Math.min(inset, l * 0.2);
    member(g, madd(a, u, k), madd(b, u, -k), r, lod, { square: sq, diag, up: o.up });
  };
  //
  const F = [
    [0, 1],
    [3, 2],
    [0, 3],
    [1, 2],
  ];
  for (let i = 0; i <= bays; i++) {
    const isEnd = i === 0 || i === bays;
    if (!(isEnd && !endNodes) || true) {
      if (i < bays || o.lastBatten !== false) {
        if (!(o.skipFirstBatten && i === 0)) {
          for (let f = 0; f < 4; f++) {
            if (!faces[f] && !o.battenAll) continue;
            seg(P(i, F[f][0]), P(i, F[f][1]), rb, false);
          }
        }
      }
    }
    if (lod < 2 && (endNodes || !isEnd) && !(o.skipFirstNode && i === 0)) {
      for (let c = 0; c < 4; c++) nodeFitting(gn || g, P(i, c), nodeR, lod, o);
    }
    if (i === bays) break;
    for (let f = 0; f < 4; f++) {
      if (!faces[f]) continue;
      const [c0, c1] = F[f];
      const a0 = P(i, c0),
        a1 = P(i, c1),
        b0 = P(i + 1, c0),
        b1 = P(i + 1, c1);
      let flip = pattern === 'warren' ? (i + (f & 1)) & 1 : pattern === 'pratt' ? f & 1 : 0;
      if (o.flip) flip ^= 1;
      if (pattern === 'x' || (o.xEvery && i % o.xEvery === 0)) {
        seg(a0, b1, rd, true);
        seg(a1, b0, rd, true);
      } else if (pattern === 'k') {
        const mid = lerp3(b0, b1, 0.5);
        seg(a0, mid, rd, true);
        seg(a1, mid, rd, true);
      } else if (flip) seg(a1, b0, rd, true);
      else seg(a0, b1, rd, true);
    }
    //
    if (o.crossEvery && i % o.crossEvery === 0 && lod < 2) {
      seg(P(i, 0), P(i, 2), rd * 0.8, true);
    }
  }
}

//
export function planarTruss(g, gn, len_, h, bays, o = {}) {
  const lod = o.lod || 0;
  const rl = o.rl || h * 0.05,
    rb = o.rb || rl * 0.7,
    rd = o.rd || rl * 0.6;
  const bay = len_ / bays;
  const hh = h / 2;
  member(g, [0, hh, 0], [len_, hh, 0], rl, lod, { square: o.square, caps: o.caps });
  member(g, [0, -hh, 0], [len_, -hh, 0], rl, lod, { square: o.square, caps: o.caps });
  for (let i = 0; i <= bays; i++) {
    const x = i * bay;
    if (!(o.skipFirstBatten && i === 0)) member(g, [x, -hh, 0], [x, hh, 0], rb, lod, { square: o.square });
    if (lod < 2 && gn) {
      nodeFitting(gn, [x, hh, 0], rl * 1.2, lod);
      nodeFitting(gn, [x, -hh, 0], rl * 1.2, lod);
    }
    if (i === bays) break;
    const x1 = x + bay;
    if (o.pattern === 'x') {
      member(g, [x, -hh, 0], [x1, hh, 0], rd, lod, { diag: true });
      member(g, [x, hh, 0], [x1, -hh, 0], rd, lod, { diag: true });
    } else if (i & 1) member(g, [x, hh, 0], [x1, -hh, 0], rd, lod, { diag: true, square: o.square });
    else member(g, [x, -hh, 0], [x1, hh, 0], rd, lod, { diag: true, square: o.square });
  }
}

//
export function triTruss(g, gn, len_, r, bays, o = {}) {
  const lod = o.lod || 0;
  const rl = o.rl || r * 0.09,
    rb = rl * 0.7,
    rd = rl * 0.6;
  const C = [0, 1, 2].map((k) => {
    const a = Math.PI / 2 + (k * TAU) / 3 + (o.rot || 0);
    return [Math.sin(a) * r, Math.cos(a) * r];
  });
  const bay = len_ / bays;
  const P = (i, c) => [i * bay, C[c][0], C[c][1]];
  for (let c = 0; c < 3; c++) member(g, P(0, c), P(bays, c), rl, lod, { caps: o.caps });
  for (let i = 0; i <= bays; i++) {
    for (let c = 0; c < 3; c++) {
      if (!(o.skipFirstBatten && i === 0)) member(g, P(i, c), P(i, (c + 1) % 3), rb, lod);
      if (lod === 0 && gn) nodeFitting(gn, P(i, c), rl * 1.2, 1);
    }
    if (i === bays) break;
    for (let c = 0; c < 3; c++) {
      const c1 = (c + 1) % 3;
      if ((i + c) & 1) member(g, P(i, c), P(i + 1, c1), rd, lod, { diag: true });
      else member(g, P(i, c1), P(i + 1, c), rd, lod, { diag: true });
    }
  }
}

//
export function taperTruss(g, gn, len_, w0, h0, w1, h1, bays, o = {}) {
  const lod = o.lod || 0;
  const rl = o.rl || Math.min(w0, h0) * 0.05,
    rb = rl * 0.7,
    rd = rl * 0.6;
  const P = (i, c) => {
    const t = i / bays,
      w = (w0 + (w1 - w0) * t) / 2,
      h = (h0 + (h1 - h0) * t) / 2;
    const sy = c === 0 || c === 1 ? 1 : -1,
      sz = c === 0 || c === 3 ? 1 : -1;
    return [t * len_, sy * h + (o.shiftY || 0) * t, sz * w];
  };
  for (let c = 0; c < 4; c++) for (let i = 0; i < bays; i++) member(g, P(i, c), P(i + 1, c), rl, lod, { caps: false });
  const F = [
    [0, 1],
    [3, 2],
    [0, 3],
    [1, 2],
  ];
  for (let i = 0; i <= bays; i++) {
    for (let f = 0; f < 4; f++) member(g, P(i, F[f][0]), P(i, F[f][1]), rb, lod);
    if (lod < 2 && gn) for (let c = 0; c < 4; c++) nodeFitting(gn, P(i, c), rl * 1.25, lod);
    if (i === bays) break;
    for (let f = 0; f < 4; f++) {
      const [c0, c1] = F[f];
      if ((i + f) & 1) member(g, P(i, c0), P(i + 1, c1), rd, lod, { diag: true });
      else member(g, P(i, c1), P(i + 1, c0), rd, lod, { diag: true });
    }
  }
}

//
export function spanX(a, b, up = Y) {
  return frameX(sub(b, a), up, a);
}

// =====================================================================================================
//
// =====================================================================================================

//
let toneN = 0;
export function tone(g, k) {
  g.rand = k ?? (++toneN * 0.6180339) % 1;
  return g;
}
export function resetTone(n = 0) {
  toneN = n;
}
export const hash1 = (v) => {
  const h = Math.sin(v * 12.9898 + 4.1) * 43758.5453;
  return h - Math.floor(h);
};

//
//
export function girderFrames(path, side) {
  const F = [];
  let d = 0;
  for (let i = 0; i < path.length; i++) {
    if (i) d += dist(path[i - 1], path[i]);
    const a = i > 0 ? norm(sub(path[i], path[i - 1])) : null,
      b = i < path.length - 1 ? norm(sub(path[i + 1], path[i])) : null;
    const t = norm(a && b ? add(a, b) : a || b);
    let s = sub(side, mul(t, dot(side, t)));
    if (len(s) < 1e-4) s = perp(t);
    s = norm(s);
    const n = cross(s, t);
    const k = a && b ? 1 / Math.max(0.6, dot(a, t)) : 1;
    F.push({ p: path[i], t, n, s, d, k });
  }
  return F;
}

//
export function secRect(w, h, c = 0, off = [0, 0]) {
  const x = w / 2,
    y = h / 2,
    k = Math.min(c, x * 0.8, y * 0.8);
  const P =
    k > 0
      ? [
          [-x + k, -y],
          [x - k, -y],
          [x, -y + k],
          [x, y - k],
          [x - k, y],
          [-x + k, y],
          [-x, y - k],
          [-x, -y + k],
        ]
      : [
          [-x, -y],
          [x, -y],
          [x, y],
          [-x, y],
        ];
  return P.map((q) => [q[0] + off[0], q[1] + off[1]]);
}

//
//
export function loft(g, F, sec, o = {}) {
  const S_ = F.map((f, i) => (typeof sec === 'function' ? sec(i, f) : sec));
  const np = S_[0].length;
  const W = (f, q) => madd(madd(f.p, f.s, q[0]), f.n, q[1] * f.k);
  const mid = S_[S_.length >> 1];
  let ext = [1e9, -1e9, 1e9, -1e9];
  for (const q of mid) {
    ext[0] = Math.min(ext[0], q[0]);
    ext[1] = Math.max(ext[1], q[0]);
    ext[2] = Math.min(ext[2], q[1]);
    ext[3] = Math.max(ext[3], q[1]);
  }
  const width = o.width ?? Math.min(ext[1] - ext[0], ext[3] - ext[2]);
  return sized(g, width, () => {
    const faceN = (i, k) => {
      const a = S_[i][k],
        b = S_[i][(k + 1) % np],
        c = S_[i + 1][k],
        e = S_[i + 1][(k + 1) % np];
      const f = F[i];
      const ex = b[0] - a[0],
        ey = b[1] - a[1];
      const hint = madd(mul(f.s, ey), f.n, -ex);
      let n = cross(sub(W(F[i + 1], e), W(f, a)), sub(W(F[i + 1], c), W(f, b)));
      if (len(n) < 1e-9) return norm(hint);
      n = norm(n);
      return dot(n, hint) < 0 ? neg(n) : n;
    };
    const smoothC = Math.cos(o.smooth ?? 0.45);
    for (let k = 0; k < np; k++) {
      const k1 = (k + 1) % np;
      const N = [];
      for (let i = 0; i < F.length - 1; i++) N.push(faceN(i, k));
      const wear = o.wearEdges && o.wearEdges.includes(k) ? 0.7 : -1;
      const ao = o.ao ? o.ao(k) : -1;
      for (let i = 0; i < F.length - 1; i++) {
        const n0 = i > 0 && dot(N[i - 1], N[i]) > smoothC ? norm(add(N[i - 1], N[i])) : N[i];
        const n1 = i < N.length - 1 && dot(N[i + 1], N[i]) > smoothC ? norm(add(N[i + 1], N[i])) : N[i];
        const l0 = Math.hypot(S_[i][k1][0] - S_[i][k][0], S_[i][k1][1] - S_[i][k][1]);
        const l1 = Math.hypot(S_[i + 1][k1][0] - S_[i + 1][k][0], S_[i + 1][k1][1] - S_[i + 1][k][1]);
        const base = g.nv;
        const V = (f, q, n, v) => {
          const p = W(f, q);
          g.vert(
            p[0],
            p[1],
            p[2],
            n[0],
            n[1],
            n[2],
            f.d + (o.u0 || 0),
            v + (o.v0 || 0),
            f.t[0],
            f.t[1],
            f.t[2],
            1,
            wear,
            ao,
          );
        };
        V(F[i], S_[i][k], n0, -l0 / 2);
        V(F[i], S_[i][k1], n0, l0 / 2);
        V(F[i + 1], S_[i + 1][k1], n1, l1 / 2);
        V(F[i + 1], S_[i + 1][k], n1, -l1 / 2);
        g.quad(base, base + 1, base + 2, base + 3);
      }
    }
    if (o.caps !== false)
      for (const e of [0, F.length - 1]) {
        if (o.caps === 'start' && e) continue;
        if (o.caps === 'end' && !e) continue;
        const f = F[e],
          n = e ? f.t : neg(f.t),
          base = g.nv;
        for (const q of S_[e]) {
          const p = W(f, q);
          g.vert(p[0], p[1], p[2], n[0], n[1], n[2], q[0], q[1], f.s[0], f.s[1], f.s[2]);
        }
        const tr = triangulate(S_[e]);
        for (let j = 0; j < tr.length; j += 3) g.tri(base + tr[j], base + tr[j + 1], base + tr[j + 2]);
      }
    return g;
  });
}

//
export function taper(g, a, b, w0, h0, w1 = w0, h1 = h0, o = {}) {
  const d = norm(sub(b, a));
  let up = o.up || Y;
  if (Math.abs(dot(d, up)) > 0.98) up = Math.abs(d[0]) < 0.9 ? X : Z;
  const side = o.side || norm(cross(d, up));
  const c = o.ch ?? Math.min(w0, h0, w1, h1) * 0.12;
  const F = girderFrames([a, b], side);
  return loft(g, F, (i) => (i ? secRect(w1, h1, c) : secRect(w0, h0, c)), {
    caps: o.caps,
    wearEdges: c > 0 ? [1, 3, 5, 7] : null,
  });
}

//
export function smoothPath(C, r = 8, segs = 4) {
  const out = [C[0].slice()];
  for (let i = 1; i < C.length - 1; i++) {
    const A = C[i - 1],
      B = C[i],
      D = C[i + 1];
    const la = dist(A, B),
      lb = dist(B, D);
    const rr = Math.min(B[5] ?? r, la * 0.45, lb * 0.45);
    const mix = (P, Q, t) => P.slice(0, 5).map((v, j) => lerp(v, Q[j], t));
    const p0 = mix(B, A, rr / la),
      p1 = mix(B, D, rr / lb);
    for (let k = 0; k <= segs; k++) {
      const t = k / segs;
      out.push([0, 1, 2, 3, 4].map((j) => (1 - t) * (1 - t) * p0[j] + 2 * t * (1 - t) * B[j] + t * t * p1[j]));
    }
  }
  out.push(C[C.length - 1].slice(0, 5));
  return out;
}

//
export function pathSampler(P, side) {
  const F = girderFrames(
    P.map((q) => q.slice(0, 3)),
    side,
  );
  F.forEach((f, i) => {
    f.w = P[i][3];
    f.h = P[i][4];
  });
  const L = F[F.length - 1].d;
  const at = (s) => {
    s = clamp(s, 0, L);
    let i = 1;
    while (i < F.length - 1 && F[i].d < s) i++;
    const a = F[i - 1],
      b = F[i],
      u = (s - a.d) / Math.max(b.d - a.d, 1e-6);
    const t = norm(sub(b.p, a.p));
    const sd = norm(sub(side, mul(t, dot(side, t))));
    return { p: lerp3(a.p, b.p, u), t, s: sd, n: cross(sd, t), w: lerp(a.w, b.w, u), h: lerp(a.h, b.h, u), d: s, k: 1 };
  };
  const pt = (f, x, y) => madd(madd(f.p, f.s, x), f.n, y);
  const slice = (s0, s1) => [at(s0), ...F.filter((f) => f.d > s0 + 0.05 && f.d < s1 - 0.05), at(s1)];
  return { F, L, at, pt, slice };
}

//
//
//
export function girder(p, C, side, o = {}) {
  const P = o.raw ? C : smoothPath(C, o.r ?? 10, o.segs ?? 4);
  const G = pathSampler(P, side);
  const gC = tone(p.g(o.chord || 'dRib')),
    gW = tone(p.g(o.web || 'dKeel'));
  const gB = p.g(o.brace || 'dBrace'),
    gJ = p.g(o.joint || 'dJoint');
  const cw = (f) => o.cw ?? clamp(Math.min(f.w, f.h) * 0.2, 0.9, 3.0);
  const ch = o.ch ?? 0.18;
  for (const a of [-1, 1])
    for (const b of [-1, 1])
      loft(
        gC,
        G.F,
        (i, f) => {
          const c = cw(f);
          return secRect(c, c * 1.15, ch, [a * (f.w / 2 - c / 2), b * (f.h / 2 - c * 0.575)]);
        },
        { wearEdges: [1, 3, 5, 7], width: G.F[0].h * 0.35 },
      );
  //
  if (fm0(G) > 8)
    for (const [v, m] of [
      [0.2, 'dChord'],
      [-0.05, 'yCableOrange'],
    ])
      tube(
        p.g(m),
        G.F.map((f) => G.pt(f, f.w * 0.28, f.h * v)),
        0.4,
        6,
      );
  const fm = G.at(G.L / 2);
  const n = Math.max(1, Math.round(G.L / (o.bay ?? clamp(fm.h * 0.95, 5, 14))));
  const S = (i) => (G.L * i) / n;
  const key = hash1(G.L + G.F[0].p[0] * 0.71 + G.F[0].p[2]);
  const clad = (i) => {
    const t = (i + 0.5) / n;
    if (o.clad) return o.clad.some(([a, b]) => t > a && t < b);
    if (o.open) return !o.open.some(([a, b]) => t > a && t < b) && (i === 0 || hash1(key * 91 + i) < 0.45);
    return (i === 0 && n > 3) || hash1(key * 91 + i * 1.3) < (o.cladP ?? 0.22);
  };
  const corner = (f, a, b) => {
    const c = cw(f);
    return G.pt(f, a * (f.w / 2 - c / 2), b * (f.h / 2 - c * 0.575));
  };
  if (o.core)
    loft(
      tone(p.g(o.core)),
      G.F,
      (i, f) => secRect(f.w * (o.coreK || 0.42), f.h * (o.coreK || 0.42), Math.min(f.w, f.h) * 0.12),
      { ao: () => 0.85 },
    );
  for (let i = 0; i <= n; i++) {
    const f = G.at(clamp(S(i), 0.6, G.L - 0.6));
    const c = cw(f),
      bw = o.braceW ? Math.min(o.braceW, c * 0.8) : c * 0.62;
    const isC = i < n && clad(i),
      wasC = i > 0 && clad(i - 1);
    const major = i === 0 || i === n || isC !== wasC || i % 4 === 0;
    //
    gJ.with(basis(f.t, f.n, f.s, f.p), () => {
      if (major && (i === 0 || i === n || isC || wasC)) {
        cbox(gJ, c * 1.1, f.h + 0.3, f.w + 0.3, 0.15);
      } else if (major) {
        for (const e of [-1, 1]) {
          cbox(gJ, c * 1.1, f.h + 0.3, c * 1.15, 0.15, [0, 0, e * (f.w / 2 - c / 2)]);
          cbox(gJ, c * 1.05, c * 1.3, f.w, 0.15, [0, e * (f.h / 2 - c * 0.575), 0]);
        }
        taper(
          gB,
          [0, -f.h / 2 + c, -f.w / 2 + c],
          [0, f.h / 2 - c, f.w / 2 - c],
          bw * 0.8,
          bw * 0.8,
          bw * 0.8,
          bw * 0.8,
          { side: X, caps: false, ch: 0 },
        );
      } else if (!isC) {
        for (const e of [-1, 1]) {
          box(gB, bw * 0.85, f.h - c, bw * 0.85, [0, 0, e * (f.w / 2 - c / 2)]);
          box(gB, bw * 0.85, bw * 0.85, f.w - c, [0, e * (f.h / 2 - c * 0.575), 0]);
          for (const d of [-1, 1])
            box(gJ, c * 1.7, c * 1.6, c * 0.5, [0, d * (f.h / 2 - c * 0.8), e * (f.w / 2 - c * 0.2)]);
        }
      }
    });
    if (i === n) break;
    const f2 = G.at(S(i + 1));
    if (isC) {
      const F = G.slice(S(i), S(i + 1));
      loft(gW, F, (k, q) => secRect(q.w - c * 0.9, q.h - c * 0.9, 0), { width: f.h, ao: () => 0.85 });
      const m = G.at((S(i) + S(i + 1)) / 2),
        bl = S(i + 1) - S(i) - 2,
        bh = m.h - 2.6 * c;
      if (bh > 1.5 && bl > 2) {
        const pick = hash1(key * 13 + i * 2.1);
        gJ.with(basis(m.t, m.n, m.s, m.p), () => {
          for (const e of [-1, 1]) {
            const z = e * (m.w / 2 - c * 0.45 + 0.2);
            if (pick < 0.4)
              beam(gJ, [-bl / 2, -bh / 2, z], [bl / 2, bh / 2, z], Math.min(0.8, bh * 0.15), 0.5, 0, Z, false);
            else if (pick < 0.7)
              for (let k = 0; k < 2; k++)
                cbox(k ? p.g('dModule') : gJ, bl * 0.35, bh * 0.55, 0.8, 0.1, [(k - 0.5) * bl * 0.45, 0, z]);
            else for (const d of [-0.25, 0, 0.25]) box(gJ, bl, Math.max(0.35, bh * 0.1), 0.5, [0, d * bh, z]);
          }
        });
      }
      continue;
    }
    const d = i & 1 ? 1 : -1;
    for (const e of [-1, 1]) {
      if (f.h > 13) {
        //
        const mid = G.pt(f2, e * (f2.w / 2 - c / 2), 0),
          mid0 = G.pt(f, e * (f.w / 2 - c / 2), 0);
        const sw = bw * 0.8;
        for (const k of [-1, 1])
          taper(gB, d > 0 ? corner(f, e, k) : corner(f2, e, k), d > 0 ? mid : mid0, sw, sw, sw, sw, {
            side: f.s,
            caps: false,
            ch: 0,
          });
        taper(gB, mid0, mid, sw * 0.7, sw * 0.7, sw * 0.7, sw * 0.7, { side: f.s, caps: false, ch: 0 });
      } else taper(gB, corner(f, e, -d * e), corner(f2, e, d * e), bw, bw, bw, bw, { side: f.s, caps: false, ch: 0 });
      taper(gB, corner(f, -d, e), corner(f2, d, e), bw * 0.85, bw * 0.85, bw * 0.85, bw * 0.85, {
        side: f.n,
        caps: false,
        ch: 0,
      });
    }
  }
  if (o.knuckles && !o.raw) knuckles(p, G, C, o.knuckles);
  return G;
}

const fm0 = (G) => {
  const f = G.at(G.L / 2);
  return Math.min(f.w, f.h);
};

//
export function collar(g, G, s, l = 3, grow = 1.2) {
  const F = G.slice(Math.max(0, s - l / 2), Math.min(G.L, s + l / 2));
  loft(g, F, (i, f) => secRect(f.w + grow, f.h + grow, grow * 0.6));
}

//
export function pinJoint(g, gb, c, ax, r, half, o = {}) {
  const segs = o.segs || (r > 4 ? 32 : 20);
  g.with(frameY(ax, c, Math.abs(ax[0]) < 0.9 ? X : Y), () => {
    cyl(g, r, -half, half, segs, { ch: r * 0.1 });
    for (const s of [-1, 1]) {
      const y = s * half;
      const pr = [
        [r * 0.62, y - s * 0.05],
        [r * 0.62, y + s * r * 0.12],
        [r * 0.52, y + s * r * 0.2],
        [0, y + s * r * 0.2],
      ];
      lathe(gb, s > 0 ? pr : pr.slice().reverse(), segs, { crease: 0.5 });
      if (r > 2.5 && o.bolts !== false)
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * TAU;
          box(gb, r * 0.09, r * 0.1, r * 0.09, [Math.cos(a) * r * 0.78, y, Math.sin(a) * r * 0.78]);
        }
    }
  });
}

//
export function ram(gBody, gRod, gPin, a, b, r, ax) {
  const m = lerp3(a, b, 0.58);
  rod(gBody, lerp3(a, b, 0.04), m, r, 14, true);
  rod(gBody, lerp3(a, b, 0.54), lerp3(a, b, 0.6), r * 1.15, 14, true);
  rod(gRod, m, lerp3(a, b, 0.97), r * 0.58, 12);
  for (const q of [a, b])
    gPin.with(frameY(ax, q, Math.abs(ax[0]) < 0.9 ? X : Y), () =>
      cyl(gPin, r * 1.25, -r * 1.3, r * 1.3, 12, { ch: r * 0.15 }),
    );
}

//
export function strut(g, gj, a, b, r, o = {}) {
  const L = dist(a, b),
    e = Math.min(r * 3, L * 0.15) / L;
  const sides = o.sides || (r > 1 ? 14 : 10);
  tube(g, [lerp3(a, b, e), lerp3(a, b, 1 - e)], r, sides);
  tube(gj, [a, lerp3(a, b, e)], (t) => r * lerp(0.6, 1.12, t), sides, { caps: false });
  tube(gj, [lerp3(a, b, 1 - e), b], (t) => r * lerp(1.12, 0.6, t), sides);
  for (const t of [e, 1 - e]) rod(gj, lerp3(a, b, t - e * 0.12), lerp3(a, b, t + e * 0.12), r * 1.16, sides, true);
  for (const q of [a, b]) sphere(gj, r * 1.15, 10, 6, q);
}

//
export function knuckles(p, G, C, k = 1) {
  const g = p.g('dJoint'),
    gb = p.g('dChord');
  for (let i = 1; i < C.length - 1; i++) {
    const a = norm(sub(C[i], C[i - 1])),
      b = norm(sub(C[i + 1], C[i]));
    if (dot(a, b) > 0.93) continue;
    let best = 0,
      bd = 1e9;
    for (let s = 0; s <= G.L; s += 0.5) {
      const d = dist(G.at(s).p, C[i]);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    const f = G.at(best);
    collar(g, G, best, f.h * 0.55 * k, 0.8);
    for (const e of [-1, 1])
      gb.with(frameY(mul(f.s, e), G.pt(f, e * (f.w / 2 + 0.5), 0), f.t), () =>
        cyl(gb, f.h * 0.24, -0.2, 0.5, 16, { ch: 0.15 }),
      );
  }
}

//
export function pier(p, a, b, w0, h0, w1 = w0, h1 = h0, o = {}) {
  const d = norm(sub(b, a));
  const side = o.side || (Math.abs(d[2]) < 0.8 ? Z : X);
  return girder(
    p,
    [
      [...a, w0, h0],
      [...b, w1, h1],
    ],
    side,
    { cladP: 0.15, ...o },
  );
}

//
const secOct = (r, off) =>
  [0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
    const a = ((k + 0.5) / 8) * TAU;
    return [off[0] + Math.cos(a) * r, off[1] + Math.sin(a) * r];
  });

//
//
//
export function lattice(p, C, side, o = {}) {
  const P = o.raw ? C : smoothPath(C, o.r ?? 6, o.segs ?? 3);
  const G = pathSampler(P, side);
  const gC = tone(p.g(o.chord || 'dHot')),
    gB = p.g(o.brace || 'dBrace'),
    gJ = p.g('dJoint');
  const fm = G.at(G.L / 2);
  const rc = o.rc ?? clamp(Math.min(fm.w, fm.h) * 0.06, 0.3, 0.7);
  const rb = rc * 0.5,
    rd = rc * 0.4;
  const corner = (f, a, b) => G.pt(f, a * (f.w / 2 - rc), b * (f.h / 2 - rc));
  for (const a of [-1, 1])
    for (const b of [-1, 1])
      loft(gC, G.F, (i, f) => secOct(rc, [a * (f.w / 2 - rc), b * (f.h / 2 - rc)]), { smooth: 0.6 });
  const splitH = fm.h > 9 ? 2 : 1,
    splitW = fm.w > 9 ? 2 : 1;
  const n = Math.max(1, Math.round(G.L / (o.bay ?? clamp(Math.max(fm.h / splitH, fm.w / splitW) * 0.9, 3, 7))));
  if (splitH > 1)
    for (const a of [-1, 1])
      tube(
        gB,
        G.F.map((f) => G.pt(f, a * (f.w / 2 - rc), 0)),
        rb,
        6,
      );
  if (splitW > 1)
    for (const b of [-1, 1])
      tube(
        gB,
        G.F.map((f) => G.pt(f, 0, b * (f.h / 2 - rc))),
        rb,
        6,
      );
  if (o.core)
    tube(
      tone(p.g(o.core)),
      G.F.map((f) => f.p),
      Math.min(fm.w, fm.h) * (o.coreK ?? 0.16),
      14,
      { caps: true },
    );
  if (o.lines !== false && Math.min(fm.w, fm.h) > 3.5) {
    const L = [
      [0.62, 0.55, 'dChord', 0.16],
      [0.62, 0.3, 'yCableOrange', 0.12],
      [0.62, 0.12, 'yCable', 0.12],
    ];
    for (const [u, v, m, r] of L)
      tube(
        p.g(m),
        G.F.map((f) => G.pt(f, (u * f.w) / 2, (v * f.h) / 2)),
        r,
        6,
      );
  }
  const faces = [
    [1, 1, 1, -1, splitH],
    [-1, -1, -1, 1, splitH],
    [-1, 1, 1, 1, splitW],
    [1, -1, -1, -1, splitW],
  ];
  for (let i = 0; i <= n; i++) {
    const f = G.at((G.L * i) / n),
      f2 = G.at((G.L * Math.min(n, i + 1)) / n);
    const major = i === 0 || i === n || i % 5 === 0;
    gJ.with(basis(f.t, f.n, f.s, f.p), () => {
      for (const a of [-1, 1])
        for (const b of [-1, 1]) {
          const y = b * (f.h / 2 - rc),
            z = a * (f.w / 2 - rc);
          cbox(gJ, rc * 2.8, rc * 2.4, rc * 2.4, rc * 0.4, [0, y, z]);
          if (i % 2 === 0) box(gJ, rc * 3, rc * 2.4, 0.1, [0, y - b * rc * 0.8, a * (f.w / 2 - rc)]);
        }
      if (major)
        for (const e of [-1, 1]) {
          box(gJ, rc * 1.3, f.h, rc * 1.0, [0, 0, e * (f.w / 2 - rc)]);
          box(gJ, rc * 1.15, rc * 1.0, f.w - 0.1, [0, e * (f.h / 2 - rc), 0]);
        }
    });
    faces.forEach(([a0, b0, a1, b1, sp], k) => {
      const A0 = corner(f, a0, b0),
        A1 = corner(f, a1, b1),
        B0 = corner(f2, a0, b0),
        B1 = corner(f2, a1, b1);
      if (!major) rod(gB, A0, A1, rb, 6);
      if (i === n) return;
      for (let j = 0; j < sp; j++) {
        const u0 = j / sp,
          u1 = (j + 1) / sp;
        const q0 = lerp3(A0, A1, u0),
          q1 = lerp3(A0, A1, u1),
          r0 = lerp3(B0, B1, u0),
          r1 = lerp3(B0, B1, u1);
        if ((i + j + k) & 1) rod(gB, q0, r1, rd, 6);
        else rod(gB, q1, r0, rd, 6);
        if (o.x && i % 5 === 0) rod(gB, (i + j + k) & 1 ? q1 : q0, (i + j + k) & 1 ? r0 : r1, rd, 6);
      }
    });
    if (i % 3 === 1 && !o.core) rod(gB, corner(f, 1, 1), corner(f, -1, -1), rd, 6);
    if (o.core && i % 2 === 0) {
      rod(gJ, madd(f.p, f.t, -0.25), madd(f.p, f.t, 0.25), Math.min(fm.w, fm.h) * (o.coreK ?? 0.16) * 1.12, 14, true);
      for (const a of [-1, 1]) rod(gB, f.p, corner(f, a, a), rd, 6);
    }
  }
  return G;
}
export function latticePier(p, a, b, w0, h0, w1 = w0, h1 = h0, o = {}) {
  const d = norm(sub(b, a));
  return lattice(
    p,
    [
      [...a, w0, h0],
      [...b, w1, h1],
    ],
    o.side || (Math.abs(d[2]) < 0.8 ? Z : X),
    o,
  );
}

//
//
export function unitFace(p, m, w, h, seed, o = {}) {
  const gJ = p.g('dJoint');
  const mats = o.mats || ['dModule', 'dRib', 'dTankGold', 'dKeel', 'dTankSilver', 'dModule', 'dRecess'];
  const cell = o.cell || 3;
  const depth = o.depth ?? 1.4;
  gJ.with(m, () => {
    if (o.plate !== false) box(p.g('dRecess'), w, 0.3, h, [0, 0.15, 0]);
    let z = -h / 2 + 0.2,
      r = 0;
    while (z < h / 2 - cell * 0.5) {
      const rh = Math.min(h / 2 - 0.2 - z, cell * (0.7 + 0.8 * hash1(seed + r * 3.1)));
      if (rh < 0.6) break;
      let x = -w / 2 + 0.2,
        c = 0;
      const rowMat = mats[Math.floor(hash1(seed * 1.7 + r * 5.3) * mats.length)];
      while (x < w / 2 - cell * 0.5) {
        const k = seed * 2.3 + r * 7.7 + c * 1.31;
        const cw = Math.min(w / 2 - 0.2 - x, cell * (0.8 + 1.4 * hash1(k)));
        if (cw < 0.6) break;
        const q = hash1(k + 0.77);
        const mat = q < 0.6 ? rowMat : mats[Math.floor(hash1(k + 4.1) * mats.length)];
        const g = tone(p.g(mat)),
          d = depth * (0.5 + 0.7 * hash1(k + 2.2));
        const cx = x + cw / 2,
          cz = z + rh / 2;
        if (q > 0.9) {
          //
          for (const e of [-0.25, 0, 0.25])
            rod(p.g('dChord'), [x, 0.5, cz + e * rh], [x + cw, 0.5, cz + e * rh], Math.min(0.2, rh * 0.1), 6);
        } else if (q > 0.8 && cw > rh) {
          g.with(M(T(cx, 0.3 + rh * 0.4, cz), RZ(-Math.PI / 2)), () =>
            cyl(g, rh * 0.4, -cw * 0.45, cw * 0.45, 12, { ch: rh * 0.2 }),
          );
          for (const e of [-0.25, 0.25]) box(gJ, 0.25, rh * 0.85, rh * 0.85, [cx + e * cw, 0.3 + rh * 0.4, cz]);
        } else {
          cbox(g, cw - 0.3, d, rh - 0.3, Math.min(0.15, d * 0.2), [cx, 0.3 + d / 2, cz]);
          if (q < 0.25)
            for (let s = 0; s < 3; s++) box(gJ, cw * 0.7, 0.12, rh * 0.1, [cx, 0.33 + d, cz + (s - 1) * rh * 0.22]);
          else if (q < 0.4) box(gJ, cw * 0.4, 0.3, rh * 0.4, [cx, 0.4 + d, cz]);
        }
        x += cw;
        c++;
      }
      z += rh;
      r++;
    }
  });
}
