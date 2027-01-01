//
//
import { clamp, mix, ss, norm, cross, dot, mix3, mul3, add, sub, len3, perp, rng, noise3 } from './util.js';

import { wornStone } from './chasm-stone.js';
//
function box(x, y, z, tags) {
  const c = (i, j, k) => [i * x, j * y, k * z];
  return [
    { n: [1, 0, 0], P: [c(1, -1, -1), c(1, 1, -1), c(1, 1, 1), c(1, -1, 1)], tag: tags[0] },
    { n: [-1, 0, 0], P: [c(-1, -1, -1), c(-1, -1, 1), c(-1, 1, 1), c(-1, 1, -1)], tag: tags[0] },
    { n: [0, 1, 0], P: [c(-1, 1, -1), c(-1, 1, 1), c(1, 1, 1), c(1, 1, -1)], tag: tags[1] },
    { n: [0, -1, 0], P: [c(-1, -1, -1), c(1, -1, -1), c(1, -1, 1), c(-1, -1, 1)], tag: tags[1] },
    { n: [0, 0, 1], P: [c(-1, -1, 1), c(1, -1, 1), c(1, 1, 1), c(-1, 1, 1)], tag: tags[2] },
    { n: [0, 0, -1], P: [c(-1, -1, -1), c(-1, 1, -1), c(1, 1, -1), c(1, -1, -1)], tag: tags[2] },
  ];
}
//
function clip(F, n, d, tag) {
  const out = [],
    cap = [];
  for (const f of F) {
    const P = f.P,
      Q = [],
      m = P.length;
    for (let i = 0; i < m; i++) {
      const a = P[i],
        b = P[(i + 1) % m],
        da = dot(n, a) - d,
        db = dot(n, b) - d;
      if (da <= 0) Q.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
        const q = mix3(a, b, da / (da - db));
        Q.push(q);
        cap.push(q);
      } else if (da === 0) cap.push(a);
    }
    if (Q.length >= 3) out.push({ n: f.n, P: Q, tag: f.tag });
  }
  if (cap.length >= 3) {
    let c = [0, 0, 0];
    for (const q of cap) c = add(c, q, 1 / cap.length);
    const u = perp(n),
      v = cross(n, u),
      U = [];
    for (const q of cap) if (!U.some((w) => len3(sub(w, q)) < 1e-5)) U.push(q);
    if (U.length >= 3) {
      U.sort((a, b) => {
        const A = sub(a, c),
          B = sub(b, c);
        return Math.atan2(dot(A, v), dot(A, u)) - Math.atan2(dot(B, v), dot(B, u));
      });
      out.push({ n, P: U, tag });
    }
  }
  return out;
}
const reach = (F, n) => {
  let m = -1e9;
  for (const f of F) for (const q of f.P) m = Math.max(m, dot(n, q));
  return m;
};
const area = (f) => {
  let a = [0, 0, 0];
  for (let i = 1; i < f.P.length - 1; i++) a = add(a, cross(sub(f.P[i], f.P[0]), sub(f.P[i + 1], f.P[0])));
  return len3(a) / 2;
};

//
//
//
export function fragment(r, kind, skew = 0.45, fine = 1) {
  const th =
    kind === 'slab'
      ? r.range(0.22, 0.4)
      : kind === 'block'
        ? r.range(0.5, 0.75)
        : kind === 'wedge'
          ? r.range(0.4, 0.65)
          : r.range(0.25, 0.55);
  const wd = kind === 'slab' ? r.range(0.55, 0.85) : r.range(0.5, 0.9);
  let F = box(1.3, th, wd * 1.3, [1, 0, 1]);
  F[3].tag = 1;
  //
  const a1 = r.g() * 0.12,
    a2 = a1 + Math.PI / 2 - Math.abs(skew) * r.range(0.6, 1.3) * (r() < 0.5 ? 1 : -1);
  const jn = (a, t) => norm([Math.cos(a), t, Math.sin(a)]);
  const cuts = [
    [jn(a1, r.g() * 0.15), 1],
    [jn(a1 + Math.PI + r.g() * 0.2, r.g() * 0.15), r.range(0.85, 1)],
    [jn(a2, r.g() * 0.2), wd],
    [jn(a2 + Math.PI + r.g() * 0.25, r.g() * 0.2), wd * r.range(0.8, 1)],
  ];
  for (const [n, d] of cuts) F = clip(F, n, d, r() < 0.5 ? 1 : 2);
  //
  {
    const n = norm([r.g() * 0.25, 1, r.g() * 0.25]);
    F = clip(F, n, th * r.range(0.8, 0.98), 0);
  }
  if (kind === 'wedge' || r() < 0.5) {
    const a = r() * 6.28,
      n = norm([Math.cos(a) * 0.7, r() < 0.7 ? 1 : -1, Math.sin(a) * 0.7]);
    F = clip(F, n, reach(F, n) * r.range(0.45, 0.75), 2);
  }
  //
  const nb = kind === 'chip' ? 1 + ((r() * 2) | 0) : 2 + ((r() * 3) | 0);
  for (let i = 0; i < nb; i++) {
    const a = r() * 6.28,
      n = norm([Math.cos(a), r.g() * 0.6, Math.sin(a)]);
    F = clip(F, n, reach(F, n) * r.range(0.62, 0.88), 2);
  }
  //
  if (fine) {
    const nc = Math.round((kind === 'chip' ? 1 : 5) * fine);
    for (let i = 0; i < nc; i++) {
      const f = r.pick(F),
        q = r.pick(f.P),
        q2 = r.pick(f.P),
        m = r() < 0.5 ? q : mix3(q, q2, 0.5);
      const n = norm(add([m[0], (m[1] / Math.max(th, 0.3)) * 0.6, m[2]], [r.g() * 0.3, r.g() * 0.3, r.g() * 0.3]));
      const R0 = reach(F, n);
      F = clip(F, n, R0 - r.range(0.05, 0.16), 2);
    }
  }
  //
  let c = [0, 0, 0],
    k = 0;
  for (const f of F)
    for (const q of f.P) {
      c = add(c, q);
      k++;
    }
  c = mul3(c, 1 / k);
  for (const f of F) {
    f.P = f.P.map((q) => sub(q, c));
    f.a = area(f);
  }
  return F;
}

//
const rotY = (a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [
    [c, 0, s],
    [0, 1, 0],
    [-s, 0, c],
  ];
};
const ap = (M, v) => [dot(M[0], v), dot(M[1], v), dot(M[2], v)];
const mm = (A, B) => A.map((row) => [0, 1, 2].map((j) => row[0] * B[0][j] + row[1] * B[1][j] + row[2] * B[2][j]));
//
function between(a, b) {
  const v = cross(a, b),
    c = dot(a, b);
  if (c < -0.9999)
    return [
      [1, 0, 0],
      [0, -1, 0],
      [0, 0, -1],
    ];
  const k = 1 / (1 + c),
    [x, y, z] = v;
  return [
    [c + x * x * k, x * y * k - z, x * z * k + y],
    [y * x * k + z, c + y * y * k, y * z * k - x],
    [z * x * k - y, z * y * k + x, c + z * z * k],
  ];
}

//
//
export function rest(r, F, R, x, z, H, o = {}) {
  //
  const order = F.map((f, i) => i).sort((a, b) => F[b].a - F[a].a);
  let down = F[order[r() < 0.5 ? 0 : Math.min(1, order.length - 1)]].n;
  if (r() < (o.roll ?? 0.15)) down = F[order[Math.min(order.length - 1, 2 + ((r() * 3) | 0))]].n;
  const g = o.grad || [0, 0],
    t = o.tilt || [0, 0];
  const upv = norm([-g[0] + t[0], 1, -g[1] + t[1]]);
  const M = mm(between([0, 1, 0], upv), mm(rotY(o.yaw ?? r() * 6.283), between(down, [0, -1, 0])));
  const W = F.map((f) => ({ n: ap(M, f.n), P: f.P.map((q) => mul3(ap(M, q), R)), tag: f.tag, a: f.a * R * R }));
  let lo = 1e9,
    hi = -1e9,
    lift = -1e9;
  const y0 = H(x, z);
  const gaps = [];
  for (const f of W)
    for (const q of f.P) {
      lo = Math.min(lo, q[1]);
      hi = Math.max(hi, q[1]);
      let h = H(x + q[0], z + q[2]);
      if (Math.abs(h - y0) > R * 1.2 + 0.1) h = y0 + g[0] * q[0] + g[1] * q[2];
      gaps.push(h - q[1]);
    }
  gaps.sort((a, b) => b - a);
  //
  lift = gaps[Math.min(gaps.length - 1, (gaps.length * 0.04) | 0)];
  const hgt = hi - lo,
    y = lift - hgt * (o.sink ?? 0.08) - 0.005;
  for (const f of W) f.P = f.P.map((q) => [q[0] + x, q[1] + y, q[2] + z]);
  return { F: W, x, y, z, R, top: hi + y, ground: y0 };
}

//
export function solidTop(S, x, z) {
  if (Math.abs(x - S.x) > S.R * 1.5 || Math.abs(z - S.z) > S.R * 1.5) return -1e9;
  let hi = 1e9,
    lo = -1e9;
  for (const f of S.F) {
    const d = dot(f.n, f.P[0]) - f.n[0] * x - f.n[2] * z;
    if (Math.abs(f.n[1]) < 1e-4) {
      if (d < 0) return -1e9;
      continue;
    }
    const y = d / f.n[1];
    if (f.n[1] > 0) hi = Math.min(hi, y);
    else lo = Math.max(lo, y);
  }
  return hi > lo ? hi : -1e9;
}

//
export function emit(G, r, S, look, o = {}) {
  if (!o.crisp) return wornStone(G, r, S, look, o);
  const tone = o.tone ?? r.range(0.78, 1.22),
    warm = r.g() * 0.06,
    hgt = Math.max(0.02, S.top - S.ground),
    detail = o.detail || 0;
  const soil = o.soil || 0,
    age = o.age ?? r();
  const uo = r() * 10,
    vo = r() * 10,
    seed = r() * 50;
  for (const f of S.F) {
    if (f.n[1] < -0.75 && !o.under) continue;
    let c =
      f.tag === 0
        ? mix3(look.body, look.old, 0.3 + 0.5 * age)
        : f.tag === 1
          ? mix3(look.body, look.old, 0.25 * age)
          : mix3(look.body, look.fresh, (1 - age) * 0.5 + 0.1);
    c = [c[0] * (1 + warm), c[1], c[2] * (1 - warm)];
    const k =
      tone *
      r.range(0.88, 1.12) *
      (o.model ? 1 + o.model * (f.n[1] * 0.45 - 0.12 + 0.3 * (f.n[0] * -0.67 + f.n[2] * 0.74)) : 1);
    G.rough = f.tag === 2 ? 0.8 : 0.9;
    //
    const T = perp(f.n),
      B = cross(f.n, T),
      fu = uo + r() * 3,
      fv = vo + r() * 3;
    const vert = (q, n, kk = 1, cv = 1) => {
      //
      const h = (q[1] - S.ground) / hgt,
        occ = ss(-0.05, o.gap ? 0.65 : 0.5, h),
        ao = mix(0.8, 1, occ);
      {
        const b = G.bent0;
        G.bn[0] = b[0] * 0.65 + n[0] * 0.35;
        G.bn[1] = b[1] * 0.65 + n[1] * 0.35;
        G.bn[2] = b[2] * 0.65 + n[2] * 0.35;
        const l = 1 / (Math.hypot(G.bn[0], G.bn[1], G.bn[2]) || 1);
        G.bn[0] *= l;
        G.bn[1] *= l;
        G.bn[2] *= l;
      }
      let col = c;
      const dirt = soil * (1 - ss(0.0, 0.45, h));
      if (dirt > 0.01) col = mix3(c, look.soil, clamp(dirt));
      G.u = dot(q, T) + fu;
      G.w = dot(q, B) + fv;
      G.ax[0] = 1;
      G.ax[1] = 0;
      G.ax[2] = f.tag === 2 ? 0.3 : 0.6 + 0.4 * age;
      G.ax[3] = f.tag === 0 ? age : 0;
      G.cav = cv * mix(0.85, 1, occ);
      return G.v(
        q[0],
        q[1],
        q[2],
        n[0],
        n[1],
        n[2],
        col,
        k * kk * mix(o.gap ? o.gap + 0.15 : 0.6, 1, occ),
        o.gap ? mix(0.55, 1, occ) : ao,
        o.gap ? mix(0.7, 1, occ) : 1,
      );
    };
    const P = f.P,
      m = P.length;
    if (!detail || f.a < 0.03) {
      const b = vert(P[0], f.n);
      for (let i = 1; i < m; i++) vert(P[i], f.n);
      for (let i = 1; i < m - 1; i++) G.t(b, b + i, b + i + 1);
      continue;
    }
    //
    let ctr = [0, 0, 0];
    for (const q of P) ctr = add(ctr, q, 1 / m);
    const sz = Math.sqrt(f.a),
      ring = [];
    //
    for (let i = 0; i < m; i++) {
      const a = P[i],
        b = P[(i + 1) % m],
        l = len3(sub(b, a)),
        n = Math.max(1, Math.min(4, Math.round(l / (sz * 0.45))));
      for (let j = 0; j < n; j++) ring.push(mix3(a, b, j / n));
    }
    const N = ring.length,
      cutA = r() * 6.28,
      cd = add(mul3(T, Math.cos(cutA)), B, Math.sin(cutA)),
      cutO = r.range(-0.2, 0.3) * sz,
      step = sz * r.range(0.03, 0.08) * (r() < 0.75 ? 1 : 0.2);
    const inner = ring.map((q) => {
      const f2 = r.range(0.45, 0.7),
        p = mix3(ctr, q, f2),
        s = dot(sub(p, ctr), cd) - cutO;
      const dz = (s > 0 ? -step : 0) + (noise3(p[0] * 6 + seed, p[1] * 6, p[2] * 6) - 0.5) * sz * 0.05;
      return { p: add(p, f.n, dz), s: s > 0 };
    });
    const mid = add(add(ctr, cd, -sz * 0.1), f.n, -step * 0.4 + (r() - 0.5) * sz * 0.04);
    const tri = (a, b, c2, kk, cv) => {
      let n = norm(cross(sub(b, a), sub(c2, a)));
      if (dot(n, f.n) < 0) n = mul3(n, -1);
      n = norm(mix3(n, f.n, 0.35));
      G.t(vert(a, n, kk, cv), vert(b, n, kk, cv), vert(c2, n, kk, cv));
    };
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N,
        A = inner[i],
        Bq = inner[j],
        kk = A.s ? 1.06 : 0.98,
        cv = A.s ? 0.9 : 1;
      tri(ring[i], ring[j], Bq.p, kk, cv);
      tri(ring[i], Bq.p, A.p, kk, cv);
      tri(A.p, Bq.p, mid, kk, cv);
    }
  }
  G.cav = -1;
}

//
export function grit(G, r, p, R, col) {
  const a = r() * 6.28,
    k = r.range(0.7, 1.25),
    h = R * r.range(0.4, 0.9),
    n = 3;
  const top = [p[0] + r.g() * R * 0.4, p[1] + h, p[2] + r.g() * R * 0.4],
    B = [];
  for (let i = 0; i < n; i++) {
    const an = a - i * 2.094 + r.g() * 0.35,
      l = R * r.range(0.7, 1.4);
    B.push([p[0] + Math.cos(an) * l, p[1] - R * 0.3, p[2] + Math.sin(an) * l]);
  }
  G.ax[0] = 0.5;
  G.ax[1] = 0;
  G.ax[2] = 0.5;
  G.ax[3] = 0;
  G.u = p[0];
  G.w = p[2];
  for (let i = 0; i < 3; i++) G.bn[i] = G.bent0[i];
  for (let i = 0; i < n; i++) {
    const A = B[i],
      C = B[(i + 1) % n],
      nn = norm(cross(sub(C, A), sub(top, A)));
    G.t(
      G.v(A[0], A[1], A[2], nn[0], nn[1], nn[2], col, k * 0.7, 0.85),
      G.v(C[0], C[1], C[2], nn[0], nn[1], nn[2], col, k * 0.7, 0.85),
      G.v(top[0], top[1], top[2], nn[0], nn[1], nn[2], col, k, 1),
    );
  }
}

//
export function fragmentKit(seed, skew) {
  const r = rng(seed),
    K = { chip: [], slab: [], block: [], wedge: [] };
  for (let i = 0; i < 16; i++) K.chip.push(fragment(r, 'chip', skew, 0));
  for (let i = 0; i < 8; i++) K.slab.push(fragment(r, 'slab', skew, 0.6));
  for (let i = 0; i < 6; i++) K.block.push(fragment(r, 'block', skew, 0.6));
  for (let i = 0; i < 6; i++) K.wedge.push(fragment(r, 'wedge', skew, 0.6));
  return K;
}
export { box as boxSolid, clip as clipSolid, reach as reachSolid, area as areaSolid };
