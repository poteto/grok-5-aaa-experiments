import {
  TAU,
  clamp,
  mix,
  ss,
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  norm,
  mix3,
  perp,
  anyPerp,
  gauss,
  rng,
  noise,
  fbm,
  Mesh,
  piece,
  spline,
  blur,
} from './kit.js';
import { Sheet } from './sheet.js';

export const FIG = {
  W: 256,
  H: 192,
  asym: 0.0004,
  rib: 0.0006,
  ribs: 13,
  eye: 0.0024,
  gain: 1.0,
  bloom: 0.8,
  green: 0.35,
  seed: 4711,
  steps: [
    [2, 2],
    [4, 4],
    [4, 8],
    [8, 12],
    [16, 16],
  ],
};

export function profile(F) {
  const P = F.prof,
    N = F.NT;
  const cap = 12 / N,
    capK = P[12 * 4 + 3] / Math.sqrt(1 - (P[12 * 4 + 1] / F.y0) ** 2);
  const at = (t, c) => {
    const f = clamp(t) * N,
      i = Math.min(N - 1, f | 0),
      u = f - i,
      v = P[i * 4 + c] + (P[i * 4 + 4 + c] - P[i * 4 + c]) * u;
    if (c === 3 && t < cap) {
      const y = P[i * 4 + 1] + (P[i * 4 + 5] - P[i * 4 + 1]) * u;
      return capK * Math.sqrt(Math.max(0, 1 - (y / F.y0) ** 2));
    }
    return v;
  };
  const sect = (a, t) => 1 + F.sect[0] * Math.cos(a - F.sect[1]) * Math.sin(Math.PI * t);
  const point = (t, a) => {
    const r = at(t, 3) * sect(a, t);
    return [at(t, 0) + Math.cos(a) * r, at(t, 1), at(t, 2) + Math.sin(a) * r * F.sq];
  };
  const dist = (x, y, z) => {
    const t = (y - F.y0) / (F.y1 - F.y0);
    if (t < F.belly) {
      const dx = x,
        dy = y / -F.y0,
        dz = z / F.sq,
        k = sect(Math.atan2(dz, dx), clamp(t)),
        q = Math.hypot(dx / (F.R * k), dy, dz / (F.R * k));
      return (q - 1) * F.R * (Math.abs(dy) > 0.7 ? -F.y0 / F.R : 1) * (q < 1e-6 ? 0 : 1) + (q < 1e-6 ? -F.R : 0);
    }
    const tc = Math.min(1, t),
      dx = x - at(tc, 0),
      dz = (z - at(tc, 2)) / F.sq,
      r = at(tc, 3) * sect(Math.atan2(dz, dx), tc),
      rr = Math.hypot(dx, dz);
    if (t > 1) return Math.hypot(Math.max(0, rr - r), y - F.y1);
    const sl = (at(tc + 0.02, 3) - at(tc - 0.02, 3)) / (0.04 * (F.y1 - F.y0));
    return (rr - r) / Math.sqrt(1 + sl * sl);
  };
  return { at, sect, point, dist };
}

export function figBind(F) {
  const NP = F.NP,
    D = [];
  for (let i = 0; i < NP; i++) {
    const y = 1 - (2 * (i + 0.5)) / NP,
      r = Math.sqrt(1 - y * y),
      a = i * 2.39996;
    D.push([r * Math.cos(a), y, r * Math.sin(a)]);
  }
  return (p) => {
    const d = norm(sub(p, F.com));
    let b = 0,
      b2 = 0,
      m = -2,
      m2 = -2;
    for (let i = 0; i < NP; i++) {
      const v = dot(D[i], d);
      if (v > m) {
        m2 = m;
        b2 = b;
        m = v;
        b = i;
      } else if (v > m2) {
        m2 = v;
        b2 = i;
      }
    }
    return [F.pb0 + b, F.pb0 + b2, clamp(0.5 + 4 * (m - m2), 0.5, 1)];
  };
}

export function buildFig(F, { rest = [0, 0, -1], face = [-1, 0, 0], levels = 5, K = FIG } = {}) {
  const pr = profile(F),
    r = rng(K.seed),
    R = F.R,
    W = K.W,
    H = K.H,
    Z = R / 0.0235,
    o3 = 0,
    bind = figBind(F);
  const NS = 2000,
    arc = new Float64Array(NS + 1);
  for (let i = 1; i <= NS; i++)
    arc[i] =
      arc[i - 1] + Math.hypot(pr.at(i / NS, 3) - pr.at((i - 1) / NS, 3), pr.at(i / NS, 1) - pr.at((i - 1) / NS, 1));
  const total = arc[NS],
    tOf = (s) => {
      const L = clamp(s) * total;
      let lo = 0,
        hi = NS;
      while (hi - lo > 1) {
        const m = (lo + hi) >> 1;
        if (arc[m] < L) lo = m;
        else hi = m;
      }
      return (lo + (L - arc[lo]) / Math.max(1e-12, arc[hi] - arc[lo])) / NS;
    };
  const sOf = (t) => arc[Math.round(clamp(t) * NS)] / total,
    sB = sOf(F.belly);
  const oldT = Array.from({ length: F.nv + 1 }, (_, j) => F.old[j * (F.nu + 1) * 8 + 3]);
  const oldC = [0, 1, 2].map((c) => {
    const A = new Float32Array(F.nu * (F.nv + 1));
    for (let j = 0; j <= F.nv; j++)
      for (let i = 0; i < F.nu; i++) A[j * F.nu + i] = F.old[(j * (F.nu + 1) + i) * 8 + 4 + c];
    const rx = Math.round(F.nu / 40),
      ry = Math.round(F.nv / 52);
    return blur(A, F.nu, F.nv + 1, rx, ry);
  });
  const oldCol = (t, u, o) => {
    let j = 0;
    while (j < F.nv - 1 && oldT[j + 1] < t) j++;
    const fv = clamp((t - oldT[j]) / Math.max(1e-6, oldT[j + 1] - oldT[j])),
      fu = u * F.nu,
      i = Math.min(F.nu - 1, fu | 0),
      w = fu - i,
      i1 = (i + 1) % F.nu;
    for (let c = 0; c < 3; c++) {
      const A = oldC[c],
        a = j * F.nu,
        b = a + F.nu;
      o[c] = mix(mix(A[a + i], A[a + i1], w), mix(A[b + i], A[b + i1], w), fv);
    }
    return o;
  };
  const faceA = Math.atan2(face[2] / F.sq, face[0]);
  const cheekA = faceA + 1.2 + r.range(-0.3, 0.3),
    triA = r() * TAU,
    cheekS = sB + 0.08;
  const NR = K.ribs,
    edges = [0];
  {
    const ws = Array.from({ length: NR }, () => r.range(0.7, 1.35)),
      sum = ws.reduce((x, y) => x + y);
    for (const w of ws) edges.push(edges.at(-1) + w / sum);
    edges[NR] = 1;
  }
  const ribs = Array.from({ length: NR }, (_, i) => ({
    k: i % 2 ? r.range(0.4, 0.75) : r.range(0.8, 1.15),
    s0: r.range(0.2, 0.5),
    ph: r() * 20,
    tone: r.range(-1, 1),
  }));
  const rib0 = r();
  const ribAt = (a, s) => {
    let u = (a / TAU + rib0 + 0.01 * Math.sin(s * 6 + o3 + a) + 0.006 * Math.sin(s * 11 + a * 3)) % 1;
    if (u < 0) u += 1;
    let i = Math.min(NR - 1, (u * NR) | 0);
    while (i > 0 && edges[i] > u) i--;
    while (i < NR - 1 && edges[i + 1] < u) i++;
    const f = (u - edges[i]) / (edges[i + 1] - edges[i]),
      Q = ribs[i];
    const w = 0.5 - 0.5 * Math.cos(TAU * f),
      prof = Math.pow(w, 0.75);
    const e = Q.k * (0.25 + 0.75 * ss(Q.s0, Q.s0 + 0.25, s)) * (0.7 + 0.6 * noise(s * 5, Q.ph, 2));
    return [prof * e, Q.tone * prof, e];
  };
  const S = new Sheet(W, H);
  S.dy = total / (H - 1);
  const tRow = new Float32Array(H),
    wrF = new Float32Array(W * H),
    ribF = new Float32Array(W * H),
    toneF = new Float32Array(W * H),
    CA = new Float32Array(W),
    SA = new Float32Array(W);
  for (let i = 0; i < W; i++) {
    CA[i] = Math.cos((i / W) * TAU);
    SA[i] = Math.sin((i / W) * TAU);
  }
  const E = K.eye * Z,
    eyePh = r() * TAU;
  for (let j = 0; j < H; j++) {
    const s = j / (H - 1),
      t = (tRow[j] = tOf(s)),
      m = s * total;
    const env = ss(0.05, 0.25, s) * (1 - ss(0.7, 0.95, s)),
      rad = pr.at(t, 3),
      ax = pr.at(t, 0),
      ay = pr.at(t, 1),
      az = pr.at(t, 2);
    const t2 = Math.min(1, t + 0.01),
      t1 = Math.max(0, t - 0.01),
      dr = pr.at(t2, 3) - pr.at(t1, 3),
      dy = pr.at(t2, 1) - pr.at(t1, 1),
      l = Math.hypot(dr, dy) || 1,
      nr = dy / l,
      ny = -dr / l;
    const nk = ss(0.66, 0.88, s) * (1 - ss(0.95, 1, s));
    const ribE =
      (0.3 + 0.8 * ss(sB, 0.8, s) + 0.25 * (1 - ss(0.08, 0.25, s))) * ss(0.04, 0.12, s) * (1 - ss(0.86, 0.98, s));
    const cheekE = 0.5 + 0.5 * gauss((s - cheekS) / 0.25),
      q = m / E;
    for (let i = 0; i < W; i++) {
      const a = (i / W) * TAU,
        k = j * W + i,
        ca = CA[i],
        sa = SA[i],
        rr = rad * pr.sect(a, t);
      let broad = K.asym * Z * env * (Math.cos(a - cheekA) * cheekE + 0.45 * Math.cos(3 * a + triA));
      broad -= 0.0006 * Z * ss(E * 4, E * 0.8, m);
      const dl = Math.hypot(ca * rad, ay * 0.9, sa * rad * F.sq) || 1;
      broad *= 1 - 0.85 * ss(0.55, 0.97, (ca * rad * rest[0] + ay * 0.9 * rest[1] + sa * rad * F.sq * rest[2]) / dl);
      const [rb, tn] = ribAt(a, s),
        rib = (rb - 0.5) * ribE;
      ribF[k] = rib;
      toneF[k] = tn * ribE;
      let h = rib * K.rib * Z * Math.min(1, rad / (0.012 * Z));
      if (nk > 0) {
        const w1 = 1 - Math.abs(2 * noise(ca * 4.2 + 5 + o3, s * 6, sa * 4.2) - 1),
          wr = ss(0.6, 1, w1) * nk;
        wrF[k] = wr;
        h -= 0.0003 * Z * wr * Math.min(1, rad / (0.008 * Z));
      }
      if (q < 4) {
        const pk = Math.sin(a * 13 + eyePh + 1.5 * Math.sin(a * 3 + eyePh)) * 0.6 + Math.sin(a * 8 - eyePh) * 0.4;
        h +=
          Z *
          (0.0002 * gauss((q - 1.1) / 0.35) * (0.9 + 0.15 * pk) -
            0.0007 * ss(0.9, 0.3, q) +
            0.00006 * pk * ss(2.6, 1.4, q) * ss(1.0, 1.4, q));
      }
      S.h[k] = h;
      S.P[k * 3] = ax + ca * (rr + nr * broad);
      S.P[k * 3 + 1] = ay + ny * broad;
      S.P[k * 3 + 2] = az + sa * (rr * F.sq + nr * broad);
    }
  }
  for (let i = 0; i < W; i++) {
    S.P[i * 3] += 1e-5 * CA[i];
    S.P[i * 3 + 2] += 1e-5 * SA[i];
  }
  S.frame(-1);
  {
    const k = ((H * 0.4) | 0) * W * 3;
    if (S.N[k] * S.P[k] + S.N[k + 2] * S.P[k + 2] < 0) S.frame(1);
  }
  const speck = new Float32Array(W * H);
  const stamp = (s, a, rad, fn) => {
    const fj = s * (H - 1),
      fi = (a / TAU) * W,
      j0 = Math.round(fj),
      i0 = Math.round(fi);
    if (j0 < 0 || j0 >= H) return;
    const ry = Math.ceil(rad / S.dy) + 1;
    for (let j = Math.max(0, j0 - ry); j <= Math.min(H - 1, j0 + ry); j++) {
      const cx = S.dx[j],
        rx = Math.min(W >> 1, Math.ceil(rad / cx) + 1);
      for (let d = -rx; d <= rx; d++) {
        const i = (((i0 + d) % W) + W) % W;
        fn(j * W + i, (i0 + d - fi) * cx, (j - fj) * S.dy);
      }
    }
  };
  const nF = 700;
  for (let q = 0; q < nF; q++) {
    const s = r.range(0.1, 0.86),
      a = r() * TAU,
      rad = r.range(0.0004, 0.00065) * (r() < 0.08 ? 1.4 : 1),
      k0 = r.range(0.3, 1);
    stamp(s, a, rad * 1.6, (k, x, y) => {
      const d = Math.hypot(x, y * 0.8) / rad;
      speck[k] = Math.max(speck[k], k0 * ss(1.4, 0.2, d));
    });
  }
  const c = [0, 0, 0],
    green = [0.042, 0.043, 0.013],
    bloomA = faceA + r.range(-0.6, 0.6),
    greenA = faceA + 0.9 + r.g() * 0.5;
  for (let j = 0; j < H; j++) {
    const s = j / (H - 1),
      t = tRow[j],
      m = s * total,
      env = ss(0.05, 0.15, s) * (1 - ss(0.9, 0.99, s)),
      pol = clamp(pr.at(t, 3) / (R * 0.85), 0.1, 1);
    for (let i = 0; i < W; i++) {
      const a = (i / W) * TAU,
        k = j * W + i,
        ca = CA[i],
        sa = SA[i],
        cp = ca * pol,
        sp_ = sa * pol;
      oldCol(t, i / W, c);
      const st1 = noise(ca * 5 + 3 + o3, s * 2.2, sa * 5),
        st2 = noise(ca * 14 + o3, s * 3.5 + 4, sa * 14),
        st3 = noise(ca * 40 + o3, s * 9 + 8, sa * 40);
      const n1 = fbm(cp * 1.4 + 7 + o3, s * 3, sp_ * 1.4, 2),
        n4 = noise(cp * 70, s * 150, sp_ * 70 + o3);
      const rb = ribF[k],
        tn = toneF[k];
      let col = mul(
        c,
        (0.72 + 0.56 * n1) *
          (0.8 + 0.4 * st1) *
          (0.88 + 0.24 * st2) *
          (0.94 + 0.12 * st3) *
          (0.96 + 0.08 * n4) *
          (1 - 0.2 * wrF[k]),
      );
      {
        const l0 = 0.2126 * col[0] + 0.7152 * col[1] + 0.0722 * col[2],
          red = 0.45 * ss(1.7, 2.4, col[0] / Math.max(col[1], 1e-4)) * ss(1, 1.6, col[0] / Math.max(col[2], 1e-4));
        col = mix3(col, [l0 * 1.25, l0 * 0.9, l0 * 1.1], red);
        const mo = ss(0.35, 0.65, fbm(cp * 1.3 + 23, s * 3, sp_ * 1.3, 2));
        col = [col[0] * mix(0.88, 1.12, mo), col[1] * mix(0.86, 1.1, mo), col[2] * mix(1.04, 0.95, mo)];
      }
      col = [col[0] * (1 + 0.3 * rb + 0.06 * tn), col[1] * (1 + 0.26 * rb + 0.04 * tn), col[2] * (1 + 0.24 * rb)];
      const gt =
        K.green *
        ss(
          0.72,
          0.98,
          s + 0.16 * (st1 - 0.5) + 0.12 * (st2 - 0.5) + 0.06 * (st3 - 0.5) + 0.07 * Math.cos(a - greenA) - 0.12 * rb,
        );
      col = mix3(col, mul(green, (0.85 + 0.3 * st2) * (1 - 0.2 * wrF[k])), 0.7 * gt);
      const rub = ss(0.46, 0.62, fbm(cp * 1.6 + 40 + o3, s * 3.2, sp_ * 1.6, 2) + (st2 - 0.5) * 0.25 + rb * 0.15);
      const bloom = clamp(
        K.bloom *
          (1 - 0.8 * rub) *
          (0.55 + 0.7 * st2 * 0.6 + 0.5 * (st3 - 0.5) + 0.3 * (n4 - 0.5)) *
          env *
          (1 - gt * 0.6) *
          (0.65 + 0.5 * ss(-0.6, 0.8, Math.cos(a - bloomA))),
      );
      const lum = 0.3 * col[0] + 0.6 * col[1] + 0.1 * col[2];
      col = mul(col, 1 - 0.08 * rub * env);
      col = mix3(
        col,
        [
          mix(col[0], lum, 0.5) * 1.35 + 0.002,
          mix(col[1], lum, 0.5) * 1.35 + 0.002,
          mix(col[2], lum, 0.5) * 1.35 + 0.0045,
        ],
        bloom * 0.6,
      );
      let rough = 0.74 + 0.18 * bloom - 0.08 * rub + 0.05 * (n4 - 0.5);
      const sp = speck[k] * env;
      col = mix3(col, [col[0] * 1.9 + 0.008, col[1] * 1.9 + 0.007, col[2] * 1.8 + 0.007], sp * 0.6);
      S.h[k] += sp * 0.00005;
      const q = m / E + (st2 - 0.5) * 0.25 + 0.1 * Math.sin(a * 5 + eyePh);
      if (q < 3) {
        const sc5 = 0.5 + 0.5 * Math.cos(5 * a + eyePh);
        col = mix3(col, [col[0] * 1.2, col[1] * 1.05, col[2] * 0.95], ss(2.4, 1.2, q) * 0.4);
        col = mix3(col, mul([0.055, 0.028, 0.026], 0.7 + 0.5 * sc5), ss(1.2, 0.85, q + 0.15 * (sc5 - 0.5)) * 0.85);
        col = mix3(col, [0.008, 0.003, 0.003], ss(0.6, 0.35, q));
        S.h[k] += 0.00012 * sc5 * ss(1.2, 0.9, q) * ss(0.4, 0.7, q);
      }
      S.O[k] = 0.95 - 0.4 * ss(0.8, 0.3, q) - 0.25 * ss(0.9, 1, s);
      S.C[k * 3] = col[0] * K.gain;
      S.C[k * 3 + 1] = col[1] * K.gain;
      S.C[k * 3 + 2] = col[2] * K.gain;
      S.R[k] = rough;
    }
  }
  const sc = W / 384,
    maps = S.bake({ range: 0.001 * Z, reach: Math.round(16 * sc), occ: 0.7, soft: Math.max(3, Math.round(10 * sc)) });
  const M = new Mesh(levels, 1 << 15);
  const steps = K.steps.slice(0, levels);
  const err = S.emit(M, 0, steps, bind, [total, maps.range, 0]);
  const surf = (s, a) => {
    const j = clamp(Math.round(s * (H - 1)), 0, H - 1),
      i = ((Math.round((a / TAU) * W) % W) + W) % W,
      k = (j * W + i) * 3;
    return [S.Q[k], S.Q[k + 1], S.Q[k + 2]];
  };
  const small = [2, 4, 4, 0, 0].slice(0, levels);
  const top = [pr.at(1, 0), pr.at(1, 1), pr.at(1, 2)],
    end = F.end,
    ax = norm(sub(end, top));
  const foot = mad(top, [0, -1, 0], 0.25 * R),
    path = spline([foot, top, mad(mix3(top, end, 0.5), perp([1, 0, 0.3], ax), 0.0004), end]);
  const A1 = anyPerp(ax),
    A2 = cross(ax, A1),
    stalkC = [0.045, 0.046, 0.018],
    brown = [0.04, 0.026, 0.018];
  M.bind = bind(top);
  const mid = [2, 2, 4, 4, 4].slice(0, levels),
    SR = R * 0.115;
  piece(
    M,
    32,
    16,
    (u, v) => {
      const a = u * TAU,
        c0 = path(v),
        d = add(mul(A1, Math.cos(a)), mul(A2, Math.sin(a)));
      const ridge = Math.sin(a * 7 + v * 2) * 0.4 + (noise(Math.cos(a) * 3, v * 5, Math.sin(a) * 3) - 0.5);
      const rad = mix(pr.at(1, 3) * 0.98, SR, ss(0.35, 0.85, v)) * (1 + 0.12 * ss(0.82, 1, v)) * (1 + 0.06 * ridge);
      const col = mul(
        mix3(stalkC, brown, 0.25 + 0.5 * ss(0.6, 1, v) + 0.2 * ridge),
        0.85 + 0.3 * noise(Math.cos(a) * 4, v * 8, Math.sin(a) * 4),
      );
      return { p: mad(c0, d, rad), c: col, ao: 0.6 + 0.4 * ss(0.3, 0.7, v), e: [2, 0.7, 0, 0] };
    },
    mid,
    { wrap: true, out: (p) => sub(p, path(0.5)) },
  );
  piece(
    M,
    16,
    4,
    (u, v) => {
      const a = u * TAU,
        d = add(mul(A1, Math.cos(a)), mul(A2, Math.sin(a))),
        rad = SR * 1.12 * (1 - v);
      return {
        p: mad(
          mad(end, d, rad),
          ax,
          0.0003 * Math.sin(v * 3) + 0.0002 * (noise(Math.cos(a) * 3, v * 4, Math.sin(a) * 3) - 0.5),
        ),
        c: mix3([0.06, 0.05, 0.03], [0.085, 0.08, 0.058], v),
        ao: 0.9,
        e: [2, 0.8, 0, 0],
      };
    },
    [2, 2, 4, 4, 4].slice(0, levels),
    { wrap: true, out: () => ax },
  );
  for (let q = 0; q < 3; q++) {
    const a0 = faceA + 0.4 + (q * TAU) / 3 + r.range(-0.2, 0.2),
      L = r.range(0.004, 0.005) * Z,
      tone = r.range(0.8, 1.2);
    piece(
      M,
      8,
      8,
      (u, v) => {
        const x = u * 2 - 1,
          s = 0.99 - (v * L) / total,
          half = 1.0 * (1 - v) ** 0.7 + 0.02,
          a = a0 + x * half;
        const p = surf(s, a),
          o = norm([p[0] - pr.at(tOf(s), 0), 0.0012, p[2] - pr.at(tOf(s), 2)]);
        return {
          p: mad(p, o, 0.0001 + 0.0003 * v * v + 0.00015 * (1 - x * x)),
          c: mul(mix3([0.045, 0.044, 0.018], [0.055, 0.036, 0.02], ss(0.3, 1, v + 0.3 * Math.abs(x))), tone),
          ao: 0.7 + 0.3 * v,
          e: [2, 0.8, 0, 0],
        };
      },
      small,
      { out: (p) => sub(p, [top[0], p[1], top[2]]) },
    );
  }
  return { M, maps, err, sheet: S, total, sOf };
}
