//
//
import { clamp, mix, ss, norm, cross, dot, mix3, mul3, add, sub, len3, perp, rng, n2, fbm } from './util.js';

import { wornBlock, wornCobble } from './chasm-talus.js';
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
export function fragment(r, kind, skew = 0.45, fine = 1) {
  const th =
    kind === 'slab'
      ? r.range(0.28, 0.42)
      : kind === 'block'
        ? r.range(0.42, 0.62)
        : kind === 'wedge'
          ? r.range(0.5, 0.75)
          : r.range(0.35, 0.6);
  const wd = kind === 'slab' ? r.range(0.6, 0.85) : r.range(0.55, 0.85);
  let F = box(1.4, th * 1.3, wd * 1.4, [1, 0, 1]);
  const a1 = r.g() * 0.1,
    a2 = a1 + Math.PI / 2 - Math.abs(skew) * r.range(0.4, 1.3) * (r() < 0.5 ? 1 : -1);
  const jn = (a, t) => norm([Math.cos(a), t, Math.sin(a)]);
  for (const [n, d] of [
    [jn(a1, r.g() * 0.25), 1],
    [jn(a1 + Math.PI + r.g() * 0.3, r.g() * 0.25), r.range(0.85, 1)],
    [jn(a2, r.g() * 0.3), wd],
    [jn(a2 + Math.PI + r.g() * 0.35, r.g() * 0.3), wd * r.range(0.75, 1)],
  ])
    F = clip(F, n, d, r() < 0.4 ? 1 : 2);
  F = clip(F, norm([r.g() * 0.3, 1, r.g() * 0.3]), th, 0);
  F = clip(F, norm([r.g() * 0.15, -1, r.g() * 0.15]), th, 1);
  //
  const nb = kind === 'wedge' ? 2 : kind === 'chip' ? 1 : 2;
  for (let i = 0; i < nb; i++) {
    const a = r() * 6.28,
      n = norm([Math.cos(a), r.range(0.3, 1.1) * (i && r() < 0.4 ? -1 : 1), Math.sin(a)]);
    F = clip(F, n, reach(F, n) * r.range(0.5, 0.72), 2);
  }
  for (let i = 0; i < fine * 2; i++) {
    const a = r() * 6.28,
      n = norm([Math.cos(a), r.g() * 0.7, Math.sin(a)]);
    F = clip(F, n, reach(F, n) * r.range(0.8, 0.9), 2);
  }
  F = chip(r, F, fine ? 3 : 1, 0.14);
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
const mid = (F) => {
  let c = [0, 0, 0],
    k = 0;
  for (const f of F)
    for (const q of f.P) {
      c = add(c, q);
      k++;
    }
  return mul3(c, 1 / (k || 1));
};
const extent = (F, n) => {
  let a = 1e9,
    b = -1e9;
  for (const f of F)
    for (const q of f.P) {
      const d = dot(n, q);
      if (d < a) a = d;
      if (d > b) b = d;
    }
  return [a, b];
};
//
function chip(r, F, n, depth) {
  for (let i = 0; i < n; i++) {
    const f = r.pick(F),
      q = r.pick(f.P),
      c = mid(F),
      v = sub(q, c),
      d = norm(add(norm(v), [r.g(), r.g(), r.g()], 0.5));
    const [a, b] = extent(F, d);
    const G = clip(F, d, b - (b - a) * depth * r.range(0.5, 1.3), 2);
    if (G.length > 3) F = G;
  }
  return F;
}
//
//
export function fracture(r, F, n = 6) {
  const ax = [
    norm([1, r.g() * 0.12, r.g() * 0.2]),
    norm([r.g() * 0.12, 1, r.g() * 0.12]),
    norm([r.g() * 0.35, r.g() * 0.12, 1]),
  ];
  const [x0, x1] = extent(F, [1, 0, 0]),
    [z0, z1] = extent(F, [0, 0, 1]),
    U = Math.max(x1 - x0, z1 - z0) * 0.5,
    C = mid(F);
  let parts = [F];
  for (let t = 0; parts.length < n && t < n * 3; t++) {
    let bi = 0,
      bs = -1;
    parts.forEach((P, i) => {
      const s = extent(P, ax[0]).concat(extent(P, ax[2]));
      const v = (s[1] - s[0]) * (s[3] - s[2]) * r.range(0.6, 1.4);
      if (v > bs) {
        bs = v;
        bi = i;
      }
    });
    const P = parts[bi],
      E = ax.map((a) => extent(P, a)),
      L = E.map((e) => e[1] - e[0]);
    const w = [L[0], L[1] * 1.4, L[2]].map((v) => v * r.range(0.7, 1.3)),
      k = w.indexOf(Math.max(...w));
    const d = norm(add(ax[k], [r.g(), r.g(), r.g()], 0.15)),
      [a, b] = extent(P, d),
      at = mix(a, b, r.range(0.3, 0.7)),
      g = U * r.range(0.008, 0.025);
    const A = clip(P, d, at - g, 3),
      B = clip(P, mul3(d, -1), -(at + g), 3);
    if (A.length < 4 || B.length < 4) continue;
    parts.splice(bi, 1, A, B);
  }
  const out = [];
  parts.forEach((P, i) => {
    const c = mid(P),
      rel = sub(c, C);
    //
    if (i && rel[1] > 0 && r() < 0.15 && parts.length > 4) return;
    const outer = P.filter((f) => f.tag !== 3 && f.n[1] > -0.5);
    for (let s = 0; s < 2 && outer.length; s++)
      if (r() < 0.6) {
        const f = r.pick(outer),
          d = norm(add(f.n, [r.g(), r.g(), r.g()], 0.12)),
          [a, b] = extent(P, d);
        const G = clip(P, d, b - (b - a) * r.range(0.05, 0.25), 2);
        if (G.length > 3) P = G;
      }
    P = chip(r, P, 3, 0.16);
    const off = add(mul3(rel, 0.02), [r.g() * 0.02 * U, -r() * 0.03 * U, r.g() * 0.02 * U]);
    const M = between([0, 1, 0], norm([r.g() * 0.04, 1, r.g() * 0.04]));
    out.push(P.map((f) => ({ n: ap(M, f.n), tag: f.tag, P: f.P.map((q) => add(add(ap(M, sub(q, c)), c), off)) })));
  });
  return out;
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
  return { F: W, x, y, z, R, top: hi + y, bot: lo + y, ground: y0, M };
}

//
//
export function emit(G, r, S, look, o = {}) {
  return wornBlock(G, r, S, look, o);
  const tone = o.tone ?? r.range(0.8, 1.2),
    warm = r() < 0.15 ? 0.1 : 0.02 + r.g() * 0.03,
    hgt = Math.max(0.02, S.top - S.ground),
    age = o.age ?? r();
  const uo = r() * 10,
    vo = r() * 10,
    L = G.L,
    b = G.bent0;
  const base = mix3(look.fresh, look.body, clamp(age * 0.8 + r.g() * 0.25));
  const old = r() < 0.12 ? look.old : base;
  for (const f of S.F) {
    const n = f.n;
    if (n[1] < -0.8) continue;
    if (f.tag === 3) {
      G.cav = 0.6;
      const v = G.n;
      for (const q of f.P) G.v(q[0], q[1], q[2], n[0], n[1], n[2], old, tone * 0.4, 0.6, 0.7);
      for (let i = 1; i < f.P.length - 1; i++) G.t(v, v + i, v + i + 1);
      continue;
    }
    let c = f.tag === 0 ? mix3(old, look.body, 0.5) : f.tag === 1 ? mix3(old, look.body, 0.3) : old;
    c = [c[0] * (1 + warm), c[1], c[2] * (1 - warm)];
    //
    const up = clamp(n[1] * 0.5 + 0.5),
      side = n[0] * L[0] + n[2] * L[2];
    const k = tone * r.range(0.9, 1.1) * mix(0.6, 1.08, ss(0.35, 0.95, up)) * (1 + 0.18 * side);
    G.rough = 0.9;
    const T = perp(n),
      B = cross(n, T);
    if (G.hb) {
      G.bn[0] = b[0] * 0.35 + n[0] * 0.65;
      G.bn[1] = b[1] * 0.35 + n[1] * 0.65;
      G.bn[2] = b[2] * 0.35 + n[2] * 0.65;
    }
    G.ax[0] = 0;
    G.ax[1] = 0;
    G.ax[2] = 1;
    G.ax[3] = n[1] > 0.6 ? age * 0.6 : age * 0.15;
    const v0 = G.n,
      P = f.P;
    if (o.rich && P.length > 2 && len3(sub(P[0], P[P.length >> 1])) > o.rich * 0.45) {
      //
      let ctr = [0, 0, 0];
      for (const q of P) ctr = add(ctr, q, 1 / P.length);
      const R = o.rich,
        put = (Q, N2, nn, kk) => {
          const v = G.n;
          for (const q of Q) {
            const occ = ss(0, 0.6, (q[1] - S.ground) / hgt);
            G.cav = mix(0.75, 1, occ);
            G.v(q[0], q[1], q[2], nn[0], nn[1], nn[2], c, k * kk * mix(0.5, 1, occ), 1, 1);
          }
          for (let i = 1; i < Q.length - 1; i++) G.t(v, v + i, v + i + 1);
        };
      const halves = (Q, d, at) => {
        const A = [],
          Bq = [],
          X = [];
        for (let i = 0; i < Q.length; i++) {
          const a = Q[i],
            b = Q[(i + 1) % Q.length],
            da = dot(d, a) - at,
            db = dot(d, b) - at;
          (da > 0 ? A : Bq).push(a);
          if (da > 0 !== db > 0) {
            const m = mix3(a, b, da / (da - db));
            A.push(m);
            Bq.push(m);
            X.push(m);
          }
        }
        return [A, Bq, X];
      };
      const facets = [];
      const cutF = (Q, depth) => {
        let m = [0, 0, 0];
        for (const q of Q) m = add(m, q, 1 / Q.length);
        const a = r() * 3.14,
          d = add(mul3(T, Math.cos(a)), B, Math.sin(a));
        if (depth > 0) {
          const [A, Bq, X] = halves(Q, d, dot(d, m) + r.g() * R * 0.15);
          if (A.length > 2 && Bq.length > 2 && X.length === 2) {
            cutF(A, depth - 1);
            cutF(Bq, depth - 1);
            return;
          }
        }
        facets.push({ Q, m, h: R * r.range(0.01, 0.07), t: add(mul3(T, r.g() * 0.12), B, r.g() * 0.12) });
      };
      cutF(P, R > 1.2 ? 2 : 1);
      for (const { Q, m, h, t } of facets) {
        const lift = (q) => Math.max(0, h + dot(t, sub(q, m))),
          Q2 = Q.map((q) => add(q, n, lift(q))),
          nn = norm(sub(n, t)),
          kk = r.range(0.9, 1.1);
        put(Q2, 0, nn, kk);
        for (let i = 0; i < Q.length; i++) {
          const j = (i + 1) % Q.length;
          let e = norm(cross(sub(Q[j], Q[i]), n));
          if (dot(e, sub(Q[i], m)) < 0) e = mul3(e, -1);
          const v = G.n;
          G.cav = 0.8;
          for (const q of [Q[i], Q[j], Q2[j], Q2[i]]) G.v(q[0], q[1], q[2], e[0], e[1], e[2], c, k * kk * 0.6, 0.8, 1);
          const w = cross(sub(Q[j], Q[i]), n);
          if (dot(w, e) > 0) G.q(v, v + 1, v + 2, v + 3);
          else G.q(v, v + 3, v + 2, v + 1);
        }
      }
      continue;
    }
    for (const q of P) {
      const occ = ss(0, 0.6, (q[1] - S.ground) / hgt);
      G.u = dot(q, T) + uo;
      G.w = dot(q, B) + vo;
      G.cav = mix(0.7, 1, occ);
      G.v(q[0], q[1], q[2], n[0], n[1], n[2], c, k * mix(0.42, 1, occ), mix(0.85, 1, occ), 1);
    }
    for (let i = 1; i < P.length - 1; i++) G.t(v0, v0 + i, v0 + i + 1);
  }
  G.cav = -1;
}

//
export function fragmentKit(seed, skew) {
  const r = rng(seed),
    K = { chip: [], slab: [], block: [], wedge: [] };
  for (let i = 0; i < 16; i++) K.chip.push(fragment(r, 'chip', skew, 0));
  for (let i = 0; i < 10; i++) {
    K.slab.push(fragment(r, 'slab', skew, 1));
    K.block.push(fragment(r, 'block', skew, 1));
    K.wedge.push(fragment(r, 'wedge', skew, 1));
  }
  return K;
}

//
const LO = new Float32Array(12),
  HI = new Float32Array(12),
  SQ = [
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
  ];
export function cobble(G, rnd, x, y, z, r, gx, gz, col, k) {
  return wornCobble(G, rnd, x, y, z, r, gx, gz, col, k);
  const yaw = rnd() * 6.283,
    cy = Math.cos(yaw),
    sy = Math.sin(yaw),
    sq = 0.5 + 0.45 * rnd(),
    ht = r * (0.35 + 0.5 * rnd()),
    tx = (rnd() - 0.5) * 1.1,
    tz = (rnd() - 0.5) * 1.1,
    sh = (rnd() - 0.5) * 0.7,
    cut = (rnd() * 4) | 0;
  for (let i = 0; i < 4; i++) {
    const f = i === cut ? 0.35 : 0.7 + 0.45 * rnd(),
      ins = 0.6 + 0.35 * rnd(),
      ex = (SQ[i][0] * f + sh * SQ[i][1]) * r,
      ez = SQ[i][1] * f * r * sq,
      X = ex * cy - ez * sy,
      Z = ex * sy + ez * cy,
      gy = gx * X + gz * Z;
    LO[i * 3] = x + X * 1.05;
    LO[i * 3 + 1] = y + gy - r * 0.45;
    LO[i * 3 + 2] = z + Z * 1.05;
    HI[i * 3] = x + X * ins;
    HI[i * 3 + 1] = y + gy * 0.7 + Math.max(r * 0.15, ht + (X * tx + Z * tz) * 0.6);
    HI[i * 3 + 2] = z + Z * ins;
  }
  G.ax[0] = 0;
  G.ax[1] = 0;
  G.ax[2] = 0;
  G.ax[3] = 0;
  G.cav = 0.95;
  const b = G.bent0;
  for (let i = 0; i < 4; i++) {
    const A = i * 3,
      B = ((i + 1) & 3) * 3;
    const ux = LO[B] - LO[A],
      uy = LO[B + 1] - LO[A + 1],
      uz = LO[B + 2] - LO[A + 2],
      vx = HI[A] - LO[A],
      vy = HI[A + 1] - LO[A + 1],
      vz = HI[A + 2] - LO[A + 2];
    let nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
    nx *= l;
    ny *= l;
    nz *= l;
    G.bn[0] = b[0] * 0.35 + nx * 0.65;
    G.bn[1] = b[1] * 0.35 + ny * 0.65;
    G.bn[2] = b[2] * 0.35 + nz * 0.65;
    const kk = k * (0.62 + 0.2 * (nx * G.L[0] + nz * G.L[2]) + 0.1 * rnd());
    const v = G.v(LO[A], LO[A + 1], LO[A + 2], nx, ny, nz, col, kk * 0.45, 0.85);
    G.v(LO[B], LO[B + 1], LO[B + 2], nx, ny, nz, col, kk * 0.45, 0.85);
    G.v(HI[B], HI[B + 1], HI[B + 2], nx, ny, nz, col, kk, 1);
    G.v(HI[A], HI[A + 1], HI[A + 2], nx, ny, nz, col, kk, 1);
    G.q(v, v + 1, v + 2, v + 3);
  }
  const ux = HI[3] - HI[0],
    uy = HI[4] - HI[1],
    uz = HI[5] - HI[2],
    vx = HI[6] - HI[0],
    vy = HI[7] - HI[1],
    vz = HI[8] - HI[2];
  const nx = uy * vz - uz * vy,
    ny = uz * vx - ux * vz,
    nz = ux * vy - uy * vx;
  G.bn[0] = b[0] * 0.5;
  G.bn[1] = 1;
  G.bn[2] = b[2] * 0.5;
  const v = G.n;
  for (let i = 0; i < 4; i++) G.v(HI[i * 3], HI[i * 3 + 1], HI[i * 3 + 2], nx, ny, nz, col, k * 1.12, 1);
  G.q(v, v + 1, v + 2, v + 3);
  G.cav = -1;
}
