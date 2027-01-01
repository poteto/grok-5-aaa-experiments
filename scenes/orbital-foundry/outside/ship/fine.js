//
//
//
import * as k from './kit.js';
const { G, add, sub, mul, madd, norm, cross, dot, len, lerp, clamp, TAU, PI, X, Y, Z, T, M, RY, frameY, basis } = k;

/*                                                                 */
export class Fine extends k.Kit {
  constructor(seed, q = 0) {
    super(seed, 0);
    this.q = q;
    this.fine = q === 0;
    this.mid = q <= 1;
    this.seedv = 0.37;
  }
  /*                  */
  L(a, b, c) {
    return this.q === 0 ? a : this.q === 1 ? b : (c ?? b);
  }
  /*                                             */
  seg(r, lo = 6) {
    const e = this.L(0.005, 0.008, 0.012),
      n = Math.round((TAU * r) / e);
    return clamp(n + (n & 1), this.L(Math.max(lo, 8), lo, Math.min(lo, 6)), this.L(14, 10, 8));
  }
  g(m) {
    const g = super.g(m);
    g.rand = this.seedv;
    g.ao = 1;
    g.wear = 0;
    return g;
  }
  /*                                */
  stamp(key, fn) {
    const id = key + '@' + this.q;
    let t = TEMPL.get(id);
    if (!t) {
      t = new Fine(7, this.q);
      t.seedv = this.seedv;
      fn(t);
      TEMPL.set(id, t);
    }
    for (const [m, s] of t.b) if (s.ni) this.g(m).append(s);
  }
}
const TEMPL = new Map();

//
export const V = (g, p, n, u, v, c = 0) =>
  g.vert(p[0], p[1], p[2], n[0], n[1], n[2], u, v, 1, 0, 0, 1, c < 0 ? 0 : c > 1 ? 1 : c, 1);

//
export const area2 = (P) => {
  let a = 0;
  for (let i = 0; i < P.length; i++) {
    const p = P[i],
      q = P[(i + 1) % P.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
};
export const ccw = (P) => (area2(P) < 0 ? P.slice().reverse() : P);
const n2 = (x, y) => {
  const l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
};

/*                                                                                              */
export function fillet(P, r, n = 3) {
  const out = [],
    m = P.length;
  for (let i = 0; i < m; i++) {
    const a = P[(i + m - 1) % m],
      b = P[i],
      c = P[(i + 1) % m],
      rr = b[2] ?? r;
    const la = Math.hypot(a[0] - b[0], a[1] - b[1]),
      lc = Math.hypot(c[0] - b[0], c[1] - b[1]);
    if (rr <= 0 || la < 1e-9 || lc < 1e-9) {
      out.push([b[0], b[1]]);
      continue;
    }
    const da = [(a[0] - b[0]) / la, (a[1] - b[1]) / la],
      dc = [(c[0] - b[0]) / lc, (c[1] - b[1]) / lc];
    const ang = Math.acos(clamp(da[0] * dc[0] + da[1] * dc[1], -1, 1));
    if (ang > 3.05 || ang < 0.05) {
      out.push([b[0], b[1]]);
      continue;
    }
    const tn = Math.tan(ang / 2),
      d = Math.min(rr / tn, la * 0.48, lc * 0.48),
      R = d * tn;
    const bis = n2(da[0] + dc[0], da[1] + dc[1]),
      h = R / Math.sin(ang / 2),
      o = [b[0] + bis[0] * h, b[1] + bis[1] * h];
    const s = [b[0] + da[0] * d - o[0], b[1] + da[1] * d - o[1]],
      e = [b[0] + dc[0] * d - o[0], b[1] + dc[1] * d - o[1]];
    let a0 = Math.atan2(s[1], s[0]),
      sw = Math.atan2(e[1], e[0]) - a0;
    if (sw > PI) sw -= TAU;
    if (sw < -PI) sw += TAU;
    const k2 = Math.max(1, Math.round((n * Math.abs(sw)) / (PI / 2)));
    for (let j = 0; j <= k2; j++) {
      const t = a0 + (sw * j) / k2;
      out.push([o[0] + Math.cos(t) * R, o[1] + Math.sin(t) * R]);
    }
  }
  return out;
}
/*                                                                    */
export function filletOpen(P, r, n = 2) {
  const out = [P[0]];
  for (let i = 1; i < P.length - 1; i++) {
    const a = P[i - 1],
      b = P[i],
      c = P[i + 1],
      rr = b.r ?? r;
    if (!(rr > 0)) {
      out.push(b);
      continue;
    }
    const la = Math.hypot(a[0] - b[0], a[1] - b[1]),
      lc = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const da = [(a[0] - b[0]) / la, (a[1] - b[1]) / la],
      dc = [(c[0] - b[0]) / lc, (c[1] - b[1]) / lc];
    const ang = Math.acos(clamp(da[0] * dc[0] + da[1] * dc[1], -1, 1));
    if (ang > 3.0 || ang < 0.1) {
      out.push(b);
      continue;
    }
    const tn = Math.tan(ang / 2),
      d = Math.min(rr / tn, la * 0.45, lc * 0.45),
      R = d * tn;
    const bis = n2(da[0] + dc[0], da[1] + dc[1]),
      h = R / Math.sin(ang / 2),
      o = [b[0] + bis[0] * h, b[1] + bis[1] * h];
    const a0 = Math.atan2(b[1] + da[1] * d - o[1], b[0] + da[0] * d - o[0]);
    let sw = Math.atan2(b[1] + dc[1] * d - o[1], b[0] + dc[0] * d - o[0]) - a0;
    if (sw > PI) sw -= TAU;
    if (sw < -PI) sw += TAU;
    for (let j = 0; j <= n; j++) {
      const t = a0 + (sw * j) / n,
        q = [o[0] + Math.cos(t) * R, o[1] + Math.sin(t) * R, b[2] ?? 0];
      if (b.m) q.m = b.m;
      out.push(q);
    }
  }
  out.push(P[P.length - 1]);
  return out;
}
/*                                                                      */
function miters(P) {
  const m = P.length;
  return P.map((b, i) => {
    const a = P[(i + m - 1) % m],
      c = P[(i + 1) % m];
    const n0 = n2(b[1] - a[1], a[0] - b[0]),
      n1 = n2(c[1] - b[1], b[0] - c[0]);
    const n = n2(n0[0] + n1[0], n0[1] + n1[1]),
      s = 1 / Math.max(0.5, n[0] * n0[0] + n[1] * n0[1]);
    return [n[0], n[1], s, n0[0] * n1[0] + n0[1] * n1[1]];
  });
}
export const inset = (P, d) => {
  const Q = ccw(P),
    N = miters(Q);
  return Q.map((p, i) => [p[0] - N[i][0] * N[i][2] * d, p[1] - N[i][1] * N[i][2] * d]);
};
export function rrect(w, h, r, n = 3, cx = 0, cy = 0) {
  r = Math.min(r, w / 2 - 1e-5, h / 2 - 1e-5);
  const o = [],
    hx = w / 2 - r,
    hy = h / 2 - r;
  for (const [sx, sy, a0] of [
    [1, 1, 0],
    [-1, 1, 1],
    [-1, -1, 2],
    [1, -1, 3],
  ])
    for (let i = 0; i <= n; i++) {
      const a = ((a0 + i / n) * PI) / 2;
      o.push([cx + sx * hx + Math.cos(a) * r, cy + sy * hy + Math.sin(a) * r]);
    }
  return o;
}
export const circle = (r, n, cx = 0, cy = 0, a0 = 0) =>
  Array.from({ length: n }, (_, i) => [cx + Math.cos(a0 + (i / n) * TAU) * r, cy + Math.sin(a0 + (i / n) * TAU) * r]);

//
/* 
                                                      
                                                                                    
                                                                                                            
                 
 */
export function sweepP(
  K,
  m,
  prof,
  ns,
  map,
  mapN,
  { closed = false, loop = false, crease = 0.7, flip = false, us = null, cav = 0 } = {},
) {
  const P = closed ? [...prof, prof[0]] : prof,
    n = P.length,
    sg = flip ? -1 : 1,
    cc = Math.cos(crease);
  const en = [],
    acc = [0];
  for (let i = 0; i < n - 1; i++) {
    const dx = P[i + 1][0] - P[i][0],
      dy = P[i + 1][1] - P[i][1],
      l = Math.hypot(dx, dy);
    en.push(l < 1e-9 ? null : [(sg * dy) / l, (-sg * dx) / l]);
    acc.push(acc[i] + l);
  }
  const prevN = (i) => {
    for (let j = 1; j < n; j++) {
      let q = i - j;
      if (q < 0) {
        if (!closed) return null;
        q += n - 1;
      }
      if (en[q]) return en[q];
    }
  };
  const nextN = (i) => {
    for (let j = 1; j < n; j++) {
      let q = i + j;
      if (q >= n - 1) {
        if (!closed) return null;
        q -= n - 1;
      }
      if (en[q]) return en[q];
    }
  };
  const blend = (a, b) => (b && a[0] * b[0] + a[1] * b[1] > cc ? n2(a[0] + b[0], a[1] + b[1]) : a);
  const rows = loop ? ns + 1 : ns;
  let cur = m,
    g = K.g(m),
    last = -1,
    lastN = null;
  const row = (j, nn) => {
    const b = g.nv,
      p = P[j],
      c = (p[2] ?? 0) + cav;
    for (let i = 0; i < rows; i++) {
      const s = i % ns;
      V(g, map(s, p[0], p[1]), mapN(s, nn[0], nn[1]), us ? us[i] : i * 0.01, acc[j], c);
    }
    return b;
  };
  for (let j = 0; j < n - 1; j++) {
    if (P[j].m && P[j].m !== cur) {
      cur = P[j].m;
      g = K.g(cur);
      last = -1;
    }
    if (!en[j]) {
      last = -1;
      continue;
    }
    const na = blend(en[j], prevN(j)),
      nb = blend(en[j], nextN(j));
    const A = last >= 0 && lastN && Math.abs(lastN[0] - na[0]) + Math.abs(lastN[1] - na[1]) < 1e-6 ? last : row(j, na);
    const B = row(j + 1, nb);
    for (let i = 0; i < rows - 1; i++) g.quad(A + i, A + i + 1, B + i + 1, B + i);
    last = B;
    lastN = nb;
  }
}

/*                                                                     */
export function turn(g, prof, segs, { crease = 0.7, a0 = 0, a1 = TAU } = {}) {
  const n = prof.length,
    cc = Math.cos(crease),
    en = [],
    acc = [0];
  let R = 0;
  for (const p of prof) R = Math.max(R, p[0]);
  for (let i = 0; i < n - 1; i++) {
    const dr = prof[i + 1][0] - prof[i][0],
      dy = prof[i + 1][1] - prof[i][1],
      l = Math.hypot(dr, dy);
    en.push(l < 1e-9 ? null : [dy / l, -dr / l]);
    acc.push(acc[i] + l);
  }
  const blend = (a, b) => (b && a[0] * b[0] + a[1] * b[1] > cc ? n2(a[0] + b[0], a[1] + b[1]) : a);
  const cs = [],
    sn = [];
  for (let s = 0; s <= segs; s++) {
    const t = a0 + ((a1 - a0) * s) / segs;
    cs.push(Math.cos(t));
    sn.push(Math.sin(t));
  }
  const row = (j, nn) => {
    const b = g.nv,
      [r, y, c = 0] = prof[j];
    for (let s = 0; s <= segs; s++)
      g.vert(
        r * cs[s],
        y,
        r * sn[s],
        nn[0] * cs[s],
        nn[1],
        nn[0] * sn[s],
        (a0 + ((a1 - a0) * s) / segs) * R,
        acc[j],
        1,
        0,
        0,
        1,
        c,
        1,
      );
    return b;
  };
  let last = -1,
    lastN = null;
  for (let j = 0; j < n - 1; j++) {
    if (!en[j]) {
      last = -1;
      continue;
    }
    const na = blend(en[j], en[j - 1]),
      nb = blend(en[j], en[j + 1]);
    const A = last >= 0 && Math.abs(lastN[0] - na[0]) + Math.abs(lastN[1] - na[1]) < 1e-6 ? last : row(j, na),
      B = row(j + 1, nb);
    for (let s = 0; s < segs; s++) g.quad(A + s, A + s + 1, B + s + 1, B + s);
    last = B;
    lastN = nb;
  }
}

/*                                                                                                             */
export function grid(g, nu, nv, fn, out, wrap = false) {
  const Q = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) Q.push(fn(i, j));
  const W = nu + 1,
    b = g.nv,
    at = (i, j) => Q[j * W + i];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const p = Q[j * W + i];
      const du =
        wrap && (i === 0 || i === nu)
          ? sub(at(1, j), at(nu - 1, j))
          : sub(at(Math.min(nu, i + 1), j), at(Math.max(0, i - 1), j));
      const dv = sub(at(i, Math.min(nv, j + 1)), at(i, Math.max(0, j - 1)));
      let n = cross(du, dv);
      const h = out(p, i, j);
      if (len(n) < 1e-13) n = h;
      n = norm(n);
      if (dot(n, h) < 0) n = mul(n, -1);
      V(g, p, n, p[4] ?? i * 0.005, p[5] ?? j * 0.005, p[3] ?? 0);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = b + j * W + i;
      g.quad(a, a + 1, a + W + 1, a + W);
    }
}

/*                                                     */
export function cap(g, P, F, w, n, c = 0) {
  const Q = ccw(P),
    b = g.nv;
  for (const p of Q) V(g, F(p[0], p[1], w), n, p[0], p[1], c);
  const t = G.triangulate(Q);
  for (let i = 0; i < t.length; i += 3) g.tri(b + t[i], b + t[i + 1], b + t[i + 2]);
}

/* 
                                                                                                          
                                                                                         
 */
export function slabF(K, m, P, o, U, Vv, w0, w1, bev = 0.0015, opt = {}) {
  const {
    top = true,
    bot = true,
    bevB = bot ? bev : 0,
    cav = 0,
    cavB = cav,
    cavT = cav,
    hole = false,
    crease = 0.6,
  } = opt;
  const g = K.g(m),
    W = norm(cross(U, Vv)),
    Q = ccw(P),
    N = miters(Q),
    n = Q.length;
  const F = (u, v, w) => [
    o[0] + U[0] * u + Vv[0] * v + W[0] * w,
    o[1] + U[1] * u + Vv[1] * v + W[1] * w,
    o[2] + U[2] * u + Vv[2] * v + W[2] * w,
  ];
  const D = (u, v, w) => [
    U[0] * u + Vv[0] * v + W[0] * w,
    U[1] * u + Vv[1] * v + W[1] * w,
    U[2] * u + Vv[2] * v + W[2] * w,
  ];
  const nb = opt.nb ?? (bev >= 0.003 ? K.L(2, 1, 1) : 1),
    th = w1 - w0;
  bev = Math.min(bev, th * 0.45);
  const bb = Math.min(bevB, th * 0.45);
  const sg = hole ? -1 : 1; //
  //
  const R = [];
  if (bb > 0)
    for (let i = 0; i <= nb; i++) {
      const a = ((i / nb) * PI) / 2;
      R.push([bb * (1 - Math.sin(a)), w0 + bb * (1 - Math.cos(a)), Math.sin(a), -Math.cos(a), cavB]);
    }
  else R.push([0, w0, 1, 0, cavB]);
  if (bev > 0)
    for (let i = 0; i <= nb; i++) {
      const a = ((i / nb) * PI) / 2;
      R.push([bev * (1 - Math.cos(a)), w1 - bev * (1 - Math.sin(a)), Math.cos(a), Math.sin(a), cavT]);
    }
  else R.push([0, w1, 1, 0, cavT]);
  const cc = Math.cos(crease);
  const en = Q.map((p, i) => {
    const q = Q[(i + 1) % n];
    return n2(q[1] - p[1], p[0] - q[0]);
  });
  const vert = (i, nn, r, acc) => {
    const p = Q[i],
      mi = N[i],
      d = r[0] * mi[2] * sg;
    return V(
      g,
      F(p[0] - mi[0] * d, p[1] - mi[1] * d, r[1]),
      D(nn[0] * r[2] * sg, nn[1] * r[2] * sg, r[3]),
      acc,
      r[1],
      r[4],
    );
  };
  let acc = 0,
    prev = null;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n,
      e = en[i],
      ep = en[(i + n - 1) % n],
      eq = en[j],
      l = Math.hypot(Q[j][0] - Q[i][0], Q[j][1] - Q[i][1]);
    if (l < 1e-9) {
      prev = null;
      continue;
    }
    const sa = ep[0] * e[0] + ep[1] * e[1] > cc,
      sb = eq[0] * e[0] + eq[1] * e[1] > cc;
    const A = sa && prev ? prev : R.map((r) => vert(i, sa ? N[i] : e, r, acc));
    const B = R.map((r) => vert(j, sb ? N[j] : e, r, acc + l));
    for (let r = 0; r < R.length - 1; r++) g.quad(A[r], B[r], B[r + 1], A[r + 1]);
    prev = sb ? B : null;
    acc += l;
  }
  const off = (d) => Q.map((p, i) => [p[0] - N[i][0] * N[i][2] * d, p[1] - N[i][1] * N[i][2] * d]);
  if (!hole) {
    if (top) cap(g, bev > 0 ? off(bev) : Q, F, w1, W, cavT);
    if (bot) cap(g, bb > 0 ? off(bb) : Q, F, w0, mul(W, -1), cavB);
  }
  return F;
}
/*                                                         */
export const slabY = (K, m, P, y0, y1, bev, opt) =>
  slabF(
    K,
    m,
    P.map((p) => [p[0], -p[1]]),
    [0, 0, 0],
    X,
    [0, 0, -1],
    y0,
    y1,
    bev,
    { bot: false, ...opt },
  );
/*                                                   */
export const slabZ = (K, m, P, t, bev, z = 0, opt) => slabF(K, m, P, [0, 0, z], X, Y, -t / 2, t / 2, bev, opt);
/*                 */
export function block(K, m, sx, sy, sz, c, r = 0.002, bev = r * 0.6, opt) {
  return slabY(K, m, rrect(sx, sz, r, r >= 0.004 ? K.L(2, 1, 1) : 1, c[0], c[2]), c[1] - sy / 2, c[1] + sy / 2, bev, {
    bot: true,
    ...opt,
  });
}

/* 
                                                                                                       
                                                                                              
                                                                                                        
 */
export function cut(g, F, N, rect, loop, steps, { open = false, floor = g, fcav, skin = true, cav = 0 } = {}) {
  const Q = ccw(loop),
    n = Q.length,
    M2 = miters(Q);
  let cx = 0,
    cy = 0;
  for (const p of Q) {
    cx += p[0] / n;
    cy += p[1] / n;
  }
  const up = N(0, 0, 1);
  if (skin && rect) {
    const [u0, v0, u1, v1] = rect;
    //
    const proj = (dx, dy) => {
      const t = Math.min(
        dx > 1e-12 ? (u1 - cx) / dx : dx < -1e-12 ? (u0 - cx) / dx : 1e9,
        dy > 1e-12 ? (v1 - cy) / dy : dy < -1e-12 ? (v0 - cy) / dy : 1e9,
      );
      return [cx + dx * t, cy + dy * t];
    };
    const ang = (p) => Math.atan2(p[1] - cy, p[0] - cx);
    const inner = Q.map((p) => V(g, F(p[0], p[1], 0), up, p[0], p[1], cav));
    const outer = Q.map((p) => {
      const o = proj(p[0] - cx, p[1] - cy);
      return V(g, F(o[0], o[1], 0), up, o[0], o[1], cav);
    });
    const corners = [
      [u1, v1],
      [u0, v1],
      [u0, v0],
      [u1, v0],
    ];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      let a = ang(Q[i]),
        b = ang(Q[j]);
      if (b <= a) b += TAU;
      let o = outer[i];
      const hit = corners
        .map((c) => {
          let t = ang(c);
          while (t < a) t += TAU;
          return [t, c];
        })
        .filter(([t]) => t > a + 1e-6 && t < b - 1e-6)
        .sort((x, y) => x[0] - y[0]);
      for (const [, c] of hit) {
        const cv = V(g, F(c[0], c[1], 0), up, c[0], c[1], cav);
        g.tri(inner[i], o, cv);
        o = cv;
      }
      g.quad(inner[i], o, outer[j], inner[j]);
    }
  }
  const S = [[0, 0, cav], ...steps];
  const at = (i, d) => [Q[i][0] - M2[i][0] * M2[i][2] * d, Q[i][1] - M2[i][1] * M2[i][2] * d];
  for (let s = 0; s < S.length - 1; s++) {
    const [d0, w0, c0] = S[s],
      [d1, w1, c1 = c0] = S[s + 1];
    if (w1 === w0 && d1 === d0) continue; //
    const nn = n2(w1 - w0, d1 - d0); //
    const gg = s === S.length - 2 && !open && Math.abs(w1 - w0) < 1e-9 ? floor : g;
    const A = [],
      B = [];
    for (let i = 0; i < n; i++) {
      const nr = N(-M2[i][0] * nn[0], -M2[i][1] * nn[0], nn[1]),
        p = at(i, d0),
        q = at(i, d1);
      A.push(V(gg, F(p[0], p[1], -w0), nr, p[0], p[1] + w0, c0));
      B.push(V(gg, F(q[0], q[1], -w1), nr, q[0], q[1] + w1, c1));
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      gg.quad(A[i], A[j], B[j], B[i]);
    }
  }
  if (!open) {
    const [d, w, c] = S[S.length - 1],
      fc = fcav ?? c,
      ctr = V(floor, F(cx, cy, -w), up, cx, cy, fc);
    const R = Q.map((_, i) => {
      const p = at(i, d);
      return V(floor, F(p[0], p[1], -w), up, p[0], p[1], c);
    });
    for (let i = 0; i < n; i++) floor.tri(ctr, R[i], R[(i + 1) % n]);
  }
}
/*                                                                      */
export function pocketSteps(K, depth, ch = 0.001, fr = 0.0015, c = 0.5) {
  if (K.q === 2) return [[0, depth, c]];
  //
  if (K.q === 1 || fr <= 0)
    return [
      [ch, ch, 0.05],
      [ch, depth, c],
    ];
  return [
    [ch, ch, 0.05],
    [ch + fr * 0.5, depth, c],
  ];
}
/*                            */
export function face(g, F, N, u0, v0, u1, v1, w = 0, c = 0, nu = 1, nv = 1) {
  const up = N(0, 0, 1),
    b = g.nv;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const u = lerp(u0, u1, i / nu),
        v = lerp(v0, v1, j / nv);
      V(g, F(u, v, w), up, u, v, typeof c === 'function' ? c(u, v) : c);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = b + j * (nu + 1) + i;
      g.quad(a, a + 1, a + nu + 2, a + nu + 1);
    }
}
/*                                           */
export const plane = (o, U, Vv) => {
  const W = norm(cross(U, Vv));
  return [
    (u, v, w) => [
      o[0] + U[0] * u + Vv[0] * v + W[0] * w,
      o[1] + U[1] * u + Vv[1] * v + W[1] * w,
      o[2] + U[2] * u + Vv[2] * v + W[2] * w,
    ],
    (u, v, w) => [U[0] * u + Vv[0] * v + W[0] * w, U[1] * u + Vv[1] * v + W[1] * w, U[2] * u + Vv[2] * v + W[2] * w],
  ];
};
export const planeY = (y = 0) => plane([0, y, 0], X, [0, 0, -1]); //

//
const hexR = (a, f) => {
  const s = (((a % (PI / 3)) + PI / 3) % (PI / 3)) - PI / 6;
  return f / Math.cos(s);
};

/*                                                                                                  */
export function hexBody(K, g, f, y0, y1, { top = true, bot = false, inner = 0, cav = 0 } = {}) {
  const per = K.L(2, 2, 1),
    rc = f / Math.cos(PI / 6),
    rt = f * 0.96,
    slope = 0.58,
    ch = (rc - rt) * slope;
  const sides = 6;
  for (let s = 0; s < sides; s++) {
    const am = ((s + 0.5) * PI) / 3,
      nx = Math.cos(am),
      nz = Math.sin(am);
    let pa = -1,
      pb = -1;
    for (let i = 0; i <= per; i++) {
      const a = ((s + i / per) * PI) / 3,
        r = hexR(a === ((s + 1) * PI) / 3 ? a - 1e-7 : a, f),
        c = Math.cos(a),
        sn = Math.sin(a);
      const yt = top ? y1 - (r - rt) * slope : y1,
        yb = bot ? y0 + (r - rt) * slope : y0;
      const A = g.vert(r * c, yb, r * sn, nx, 0, nz, a * f, yb, 1, 0, 0, 1, cav + (bot ? 0 : 0.25), 1),
        B = g.vert(r * c, yt, r * sn, nx, 0, nz, a * f, yt, 1, 0, 0, 1, cav, 1);
      if (i) g.quad(pa, A, B, pb);
      pa = A;
      pb = B;
    }
  }
  const n = sides * per,
    l = Math.hypot(slope, 1);
  for (const [on, y, sg] of [
    [top, y1, 1],
    [bot, y0, -1],
  ]) {
    if (!on) continue;
    const b = g.nv;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TAU,
        r = hexR(i % per === 0 ? a + 1e-7 : a, f),
        c = Math.cos(a),
        sn = Math.sin(a),
        yy = y - sg * (r - rt) * slope;
      g.vert(r * c, yy, r * sn, (slope / l) * c, sg / l, (slope / l) * sn, r * c, r * sn, 1, 0, 0, 1, cav, 1);
      g.vert(rt * c, y, rt * sn, (slope / l) * c, sg / l, (slope / l) * sn, rt * c, rt * sn, 1, 0, 0, 1, cav, 1);
    }
    for (let i = 0; i < n; i++) g.quad(b + i * 2, b + i * 2 + 2, b + i * 2 + 3, b + i * 2 + 1);
    if (sg > 0)
      turn(
        g,
        [
          [rt, y, cav],
          [inner, y, cav],
        ],
        n,
      );
  }
  return ch;
}

/*                                                                           */
export function thread(K, g, r, y0, y1, pitch = r * 0.32, { tip = true, inside = false } = {}) {
  const L = y1 - y0,
    d = pitch * 0.55,
    sg = inside ? -1 : 1;
  if (K.q > 0 || L < pitch * 1.5) {
    const pr = [
      [r - d * 0.5, y0, 0.3],
      [r - d * 0.5, y1 - (tip ? d : 0), 0.2],
    ];
    if (tip) pr.push([r - d * 1.5, y1, 0.1], [0, y1, 0.1]);
    turn(g, inside ? pr.reverse() : pr, K.L(8, 6, 6));
    return;
  }
  const segs = 8,
    turns = L / pitch,
    steps = Math.ceil(turns * segs);
  //
  const prof = [
    [0, 0, 0.75],
    [0.5, 1, 0.1],
    [1, 0, 0.75],
  ];
  const fn = [
    [0.6, -0.8],
    [0.6, 0.8],
  ];
  for (let e = 0; e < 2; e++) {
    const b = g.nv;
    for (let i = 0; i <= steps + segs; i++) {
      const a = (i / segs) * TAU,
        c = Math.cos(a),
        s = Math.sin(a),
        base = y0 - pitch + (i / segs) * pitch;
      for (let q = 0; q < 2; q++) {
        const [t, h, cv] = prof[e + q];
        let y = clamp(base + t * pitch, y0, y1);
        let hh = h;
        if (tip && !inside) hh *= clamp((y1 - y) / (pitch * 0.8), 0, 1);
        const rr = r - sg * d * (1 - hh),
          [nr, ny] = fn[e];
        g.vert(rr * c, y, rr * s, sg * nr * c, ny, sg * nr * s, a * r, y, 1, 0, 0, 1, cv, 1);
      }
      if (i) g.quad(b + i * 2 - 2, b + i * 2, b + i * 2 + 1, b + i * 2 - 1);
    }
  }
  if (tip && !inside)
    turn(
      g,
      [
        [r - d, y1, 0.1],
        [0, y1 + d * 0.2, 0],
      ],
      segs,
    );
}

/*                                                                 */
export function socket(K, g, R, f, y, depth, segs) {
  const n = Math.max(12, Math.round(segs / 6) * 6),
    rc = f / Math.cos(PI / 6);
  const b = g.nv;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU,
      c = Math.cos(a),
      s = Math.sin(a),
      hr = hexR(a + (i % (n / 6) ? 0 : 1e-7), f);
    g.vert(R * c, y, R * s, 0, 1, 0, R * c, R * s, 1, 0, 0, 1, 0, 1);
    g.vert(hr * c, y, hr * s, 0, 1, 0, hr * c, hr * s, 1, 0, 0, 1, 0.05, 1);
  }
  for (let i = 0; i < n; i++) {
    const q = b + i * 2;
    g.quad(q, q + 2, q + 3, q + 1);
  }
  const yl = y;
  let c00 = 0;
  for (let s = 0; s < 6; s++) {
    const a0 = (s * PI) / 3,
      a1 = a0 + PI / 3,
      am = a0 + PI / 6,
      nx = -Math.cos(am),
      nz = -Math.sin(am);
    const p = [Math.cos(a0) * rc, Math.sin(a0) * rc],
      q = [Math.cos(a1) * rc, Math.sin(a1) * rc];
    const i0 = g.vert(p[0], yl, p[1], nx, 0, nz, 0, 0, 1, 0, 0, 1, 0.45, 1);
    g.vert(q[0], yl, q[1], nx, 0, nz, rc, 0, 1, 0, 0, 1, 0.45, 1);
    g.vert(q[0], y - depth, q[1], nx, 0, nz, rc, depth, 1, 0, 0, 1, 0.9, 1);
    g.vert(p[0], y - depth, p[1], nx, 0, nz, 0, depth, 1, 0, 0, 1, 0.9, 1);
    g.quad(i0, i0 + 1, i0 + 2, i0 + 3);
    const c0 = s ? c00 : (c00 = g.vert(0, y - depth - f * 0.5, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 1));
    const c1 = g.vert(p[0], y - depth, p[1], 0, 1, 0, p[0], p[1], 1, 0, 0, 1, 0.95, 1),
      c2 = g.vert(q[0], y - depth, q[1], 0, 1, 0, q[0], q[1], 1, 0, 0, 1, 0.95, 1);
    g.tri(c0, c1, c2);
  }
}

export function washer(K, g, ri, ro, y, t) {
  const n = K.L(10, 8, 6),
    c = t * 0.4;
  turn(
    g,
    [
      [ro, y, 0.4],
      [ro - c, y + t, 0.05],
      [ri, y + t, 0.3],
    ],
    n,
    { crease: 0.3 },
  );
}

/*                                               */
export function capScrew(K, c, r, m = 'ti', { h = r * 1.1, wash = null, rot = 0 } = {}) {
  K.at(M(T(c[0], c[1], c[2]), RY(rot)), () =>
    K.stamp(`cs${r}${m}${h}${wash}`, (S) => {
      let y = 0;
      if (wash) {
        washer(S, wash && S.g(wash), r * 0.9, r * 1.45, 0, r * 0.22);
        y = r * 0.22;
      }
      const g = S.g(m),
        n = 12,
        ch = r * 0.14;
      if (S.q >= 1 || r < 0.0058) {
        //
        const s = S.L(8, 6, 6),
          rt = S.fine ? r - ch : r;
        turn(
          g,
          S.fine
            ? [
                [r, y, 0.45],
                [r, y + h - ch, 0],
                [rt, y + h, 0],
              ]
            : [
                [r, y, 0.4],
                [r, y + h, 0.05],
              ],
          s,
          { crease: 0.9 },
        );
        turn(
          g,
          [
            [rt, y + h, 0],
            [r * 0.5, y + h, 0.05],
          ],
          s,
        );
        turn(
          g,
          S.fine
            ? [
                [r * 0.5, y + h, 0.6],
                [r * 0.46, y + h * 0.5, 0.95],
                [0, y + h * 0.45, 1],
              ]
            : [
                [r * 0.5, y + h, 0.7],
                [0, y + h * 0.5, 1],
              ],
          s,
          { crease: 0.3 },
        );
        return;
      }
      turn(
        g,
        [
          [r, y, 0.45],
          [r, y + h - ch, 0],
          [r - ch, y + h, 0],
        ],
        n,
        { crease: 0.9 },
      );
      socket(S, g, r - ch, r * 0.46, y + h, h * 0.6, n);
    }),
  );
}
/*                                                      */
export function hexBolt(K, c, f, m = 'gun', { h = f * 1.0, wash = 'ti', rot = 0, flange = true } = {}) {
  K.at(M(T(c[0], c[1], c[2]), RY(rot)), () =>
    K.stamp(`hb${f}${m}${h}${wash}${flange}`, (S) => {
      let y = 0;
      if (wash) {
        washer(S, S.g(wash), f * 0.8, f * 1.55, 0, f * 0.25);
        y = f * 0.25;
      }
      const g = S.g(m);
      if (flange && S.fine) {
        const n = S.L(10, 8);
        turn(
          g,
          S.fine
            ? [
                [f * 1.3, y, 0.35],
                [f * 1.3, y + h * 0.14, 0.1],
                [f * 0.95, y + h * 0.3, 0.2],
              ]
            : [
                [f * 1.3, y, 0.35],
                [f * 1.25, y + h * 0.2, 0.05],
                [f * 0.95, y + h * 0.3, 0.25],
              ],
          n,
          { crease: 0.6 },
        );
        y += h * 0.25;
        h2(S, g, f, y, y + h * 0.8);
      } else h2(S, g, f, y, y + h * (flange && S.q === 1 ? 1.05 : 1));
    }),
  );
}
function h2(S, g, f, y0, y1) {
  if (S.q >= 1) {
    turn(
      g,
      [
        [f * 1.1, y0, 0.3],
        [f * 1.1, y1 - f * 0.15, 0],
        [f * 0.9, y1, 0],
        [0, y1, 0],
      ],
      6,
      { crease: 0.3 },
    );
    return;
  }
  hexBody(S, g, f, y0, y1);
}
/*                                                                    */
export function studNut(K, c, r, m = 'ti', { nut = m, wash = 'ti', rot = 0, out = r * 1.3 } = {}) {
  K.at(M(T(c[0], c[1], c[2]), RY(rot)), () =>
    K.stamp(`sn${r}${m}${nut}${wash}${out}`, (S) => {
      let y = 0;
      if (wash) {
        washer(S, S.g(wash), r * 0.9, r * 2.1, 0, r * 0.35);
        y = r * 0.35;
      }
      const g = S.g(nut),
        f = r * 1.5,
        h = r * 1.5;
      if (S.q >= 1)
        turn(
          g,
          [
            [f * 1.1, y, 0.3],
            [f * 1.1, y + h, 0],
            [r, y + h, 0.2],
          ],
          6,
          { crease: 0.3 },
        );
      else hexBody(S, g, f, y, y + h, { inner: r * 0.9 });
      thread(S, S.g(m), r, y + h - r * 0.1, y + h + out, Math.max(r * 0.45, 0.002));
    }),
  );
}
/*                           */
export function pinHead(K, c, r, m = 'ti', h = r * 0.5) {
  K.at(T(...c), () =>
    K.stamp(`ph${r}${m}${h}`, (S) => {
      const g = S.g(m),
        n = S.L(8, 6, 6);
      turn(
        g,
        S.fine
          ? [
              [r, 0, 0.4],
              [r, h * 0.4, 0.1],
              [r * 0.8, h * 0.9, 0],
              [0, h, 0],
            ]
          : [
              [r, 0, 0.35],
              [r * 0.85, h, 0.05],
              [0, h, 0],
            ],
        n,
        { crease: 1.2 },
      );
    }),
  );
}
/*                                           */
export const on = (K, c, n, fn, hint) => K.at(frameY(n, c, hint || (Math.abs(n[0]) < 0.9 ? X : Z)), fn);

/*                                                                                    */
export function bar(K, m, a, b, r, prof) {
  const L = k.dist(a, b),
    d = norm(sub(b, a));
  K.at(frameY(d, a, Math.abs(d[0]) < 0.9 ? X : Y), () =>
    turn(
      K.g(m),
      prof
        ? prof(L)
        : [
            [r, 0],
            [r, L],
          ],
      K.seg(r, 8),
    ),
  );
}

/*                                                                                                     */
export function weld(K, m, pts, w, h, pitch = 0.006, loop = true) {
  const g = K.g(m),
    acc = [0],
    N = pts.length;
  for (let i = 1; i <= N; i++) acc.push(acc[i - 1] + k.dist(pts[i - 1].p, pts[i % N].p));
  const L = loop ? acc[N] : acc[N - 1],
    per = K.fine ? 2 : 1,
    cnt = Math.max(4, Math.round(L / pitch)),
    nu = K.fine ? cnt * per : Math.max(8, Math.round(L / K.L(0.05, 0.05, 0.1))),
    nv = 2;
  let j0 = 0;
  grid(
    g,
    nu,
    nv,
    (i, j) => {
      const s = (i / nu) * L;
      if (i === 0) j0 = 0;
      while (j0 < N - 1 && acc[j0 + 1] < s) j0++;
      const A = pts[j0],
        B = pts[(j0 + 1) % N],
        t = clamp((s - acc[j0]) / (acc[j0 + 1] - acc[j0] || 1), 0, 1);
      const p = k.lerp3(A.p, B.p, t),
        n = norm(k.lerp3(A.n, B.n, t)),
        sd = norm(k.lerp3(A.s, B.s, t));
      const x = (j / nv) * 2 - 1,
        dome = Math.sqrt(Math.max(0, 1 - x * x));
      //
      const ph = ((s / L) * cnt - 0.6 * x * x) % 1,
        rip = K.fine ? 0.88 + 0.12 * Math.sin(Math.abs(ph) * PI) : 0.956;
      const q = madd(madd(p, sd, (x * w) / 2), n, h * dome * rip - h * 0.15);
      return [q[0], q[1], q[2], 0.25 * (1 - dome) + (1 - rip) * 0.6, s, (x * w) / 2];
    },
    (p, i) => pts[Math.min(N - 1, Math.floor((i / nu) * N))].n,
  );
}

/*                                                                                                     */
export function finish(K, name) {
  const cav = [];
  for (const [, g] of K.b) if (g.ni) for (let i = 0; i < g.nv; i++) cav.push(g.v[i * G.VS + 13]);
  const model = K.build(name),
    E = model.mesh.edges,
    A = model.mesh.ao;
  for (let i = 0; i < E.length; i++) {
    const c = clamp(cav[i], 0, 1);
    E[i] = CAV0 + c * CAVS;
    A[i] = 1 - c * 0.6;
  }
  return model;
}
export const CAV0 = 2,
  CAVS = 8;

/*                                                                                                       */
export function ring2(g, F, N, O, I, c = 0) {
  const A = ccw(O),
    B = ccw(I),
    up = N(0, 0, 1);
  let cx = 0,
    cy = 0;
  for (const p of B) {
    cx += p[0] / B.length;
    cy += p[1] / B.length;
  }
  const hit = (P, dx, dy) => {
    let best = Infinity;
    for (let i = 0; i < P.length; i++) {
      const a = P[i],
        b = P[(i + 1) % P.length],
        ex = b[0] - a[0],
        ey = b[1] - a[1],
        den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-14) continue;
      const ax = a[0] - cx,
        ay = a[1] - cy,
        t = (ax * ey - ay * ex) / den,
        u = (ax * dy - ay * dx) / den;
      if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6 && t < best) best = t;
    }
    return best;
  };
  const angs = [...A, ...B]
    .map((p) => Math.atan2(p[1] - cy, p[0] - cx))
    .sort((a, b) => a - b)
    .filter((a, i, l) => !i || a - l[i - 1] > 1e-4);
  const b0 = g.nv;
  let n = 0;
  for (const a of angs) {
    const dx = Math.cos(a),
      dy = Math.sin(a),
      t0 = hit(B, dx, dy),
      t1 = hit(A, dx, dy);
    if (!isFinite(t0) || !isFinite(t1)) continue;
    for (const t of [t0, Math.max(t0, t1)]) {
      const u = cx + dx * t,
        v = cy + dy * t;
      V(g, F(u, v, 0), up, u, v, c);
    }
    n++;
  }
  for (let i = 0; i < n; i++) {
    const a = b0 + i * 2,
      b = b0 + ((i + 1) % n) * 2;
    g.quad(a, a + 1, b + 1, b);
  }
}
