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
  len,
  norm,
  mix3,
  perp,
  turn,
  wrapA,
  gauss,
  rng,
  noise,
  fbm,
  Mesh,
  piece,
  spline,
  unflat,
} from './kit.js';
import { Sheet } from './sheet.js';

export const TWIG = { W: 48, H: 768, gain: 1.0 };
const flare = (t) => {
  const x = clamp(1 - t / 0.1);
  return 1 + 0.7 * x * x * (3 - 2 * x);
};

export function twigBind(T, u) {
  const f = clamp(u) * T.nT - 0.5,
    i = Math.floor(f);
  if (i < 0) return [T.b0, 0, f + 1];
  if (i >= T.nT - 1) return [T.b0 + i, T.b0 + i, 1];
  return [T.b0 + i + 1, T.b0 + i, f - i];
}

export function buildTwig(T, { levels = 5, K = TWIG } = {}) {
  const r = rng(808),
    W = K.W,
    H = K.H,
    C0 = unflat(T.col);
  let P0 = unflat(T.line);
  const pin = Math.round(T.uT * T.n);
  for (let it = 0; it < 6; it++)
    P0 = P0.map((p, i) =>
      i === 0 || i === T.n ? p : mix3(p, mix3(P0[i - 1], P0[i + 1], 0.5), 0.5 * ss(0, 4, Math.abs(i - pin))),
    );
  const path = spline(P0);
  const acc = [0];
  for (let i = 1; i <= T.n; i++) acc.push(acc[i - 1] + len(sub(P0[i], P0[i - 1])));
  const total = acc[T.n],
    mOf = (u) => {
      const f = clamp(u) * T.n,
        i = Math.min(T.n - 1, f | 0);
      return mix(acc[i], acc[i + 1], f - i);
    };
  const uOf = (m) => {
    let i = 0;
    while (i < T.n - 1 && acc[i + 1] < m) i++;
    return (i + clamp((m - acc[i]) / (acc[i + 1] - acc[i]))) / T.n;
  };
  const girth = (u) => {
    const f = clamp(u) * T.n,
      i = Math.min(T.n - 1, f | 0);
    return mix(T.girth[i], T.girth[i + 1], f - i) * flare(u);
  };
  const tan = (u) => norm(sub(path(u + 0.015), path(u - 0.015)));
  const frameAt = (u) => {
    const t = tan(u),
      A = perp([0, 0, 1], t);
    return [t, A, cross(t, A)];
  };
  const dirAt = (F, a) => add(mul(F[1], Math.cos(a)), mul(F[2], Math.sin(a)));
  const angOf = (u, d) => {
    const F = frameAt(u);
    return Math.atan2(dot(d, F[2]), dot(d, F[1]));
  };
  const nodes = [];
  const nodeAt = (u) => {
    let n = nodes.find((q) => Math.abs(mOf(q.u) - mOf(u)) < 0.012);
    if (!n)
      nodes.push((n = { u, m: mOf(u), grow: [], k: r.range(0.8, 1.2), ph: r() * 9, tilt: r.range(0.0006, 0.0015) }));
    return n;
  };
  for (const g of T.grow) if (g.u < 0.99) nodeAt(g.u).grow.push(g);
  const fruit = nodeAt(T.uT);
  fruit.fruit = angOf(T.uT, sub(T.hangEnd, T.knot));
  const sorted = () => nodes.sort((a, b) => a.u - b.u);
  sorted();
  const bare = [];
  let last = 0.03;
  for (const n of [...nodes, { m: total }]) {
    const gap = n.m - last,
      c = Math.floor(gap / 0.05);
    for (let i = 1; i <= c; i++) bare.push(last + (gap * (i + r.range(-0.15, 0.15))) / (c + 1));
    last = n.m;
  }
  bare.forEach((m, i) => {
    const n = nodeAt(uOf(m));
    n.scar = (i % 2 ? 0.55 : -0.45) + r.range(-0.3, 0.3);
  });
  sorted();
  nodes.forEach((n, i) => {
    if (n.scar == null && n !== fruit && i % 2 === 1 && !n.grow.some((g) => g.fig))
      n.scar = (i % 4 === 1 ? 0.5 : -0.5) + r.range(-0.2, 0.2);
    if (n.grow.length) n.a = angOf(n.u, n.grow.find((g) => !g.fig)?.d || n.grow[0].d);
    else n.a = n.scar ?? 0;
  });
  const S = new Sheet(W, H);
  S.dy = total / (H - 1);
  const FR = [],
    U = new Float32Array(H),
    RAD = new Float32Array(H);
  for (let j = 0; j < H; j++) {
    const m = j * S.dy,
      u = (U[j] = uOf(m)),
      F = (FR[j] = frameAt(u)),
      c = path(u),
      g = girth(u);
    let sw = 0;
    const near = nodes.filter((n) => Math.abs(n.m - m) < 0.03);
    for (const n of near) sw += 0.26 * n.k * gauss((m - n.m) / 0.0055);
    const tip = 1 - 0.45 * ss(total - 0.006, total, m);
    RAD[j] = g * tip;
    for (let i = 0; i < W; i++) {
      const a = (i / W) * TAU,
        d = dirAt(F, a),
        k = j * W + i;
      let q = g * (1 + sw + 0.05 * (noise(Math.cos(a) * 1.2, m * 40, Math.sin(a) * 1.2) - 0.5) * 2) * tip;
      for (const n of near) {
        const dm = m - n.m;
        for (const gr of n.grow) {
          gr.a ??= angOf(n.u, gr.d);
          q += g * (gr.fig ? 0.3 : 0.32) * gauss(wrapA(a - gr.a) / 0.8) * gauss((dm + 0.001) / 0.004);
        }
        if (n.scar != null) q += g * 0.3 * gauss(wrapA(a - n.scar) / 0.75) * gauss((dm + 0.0015) / 0.0035);
        if (n.fruit != null) q += g * 0.35 * gauss(wrapA(a - n.fruit) / 0.8) * gauss(dm / 0.004);
      }
      S.P[k * 3] = c[0] + d[0] * q;
      S.P[k * 3 + 1] = c[1] + d[1] * q;
      S.P[k * 3 + 2] = c[2] + d[2] * q;
    }
  }
  S.frame(1);
  {
    const k = (H >> 1) * W * 3,
      c = path(U[H >> 1]);
    if (S.N[k] * (S.P[k] - c[0]) + S.N[k + 1] * (S.P[k + 1] - c[1]) + S.N[k + 2] * (S.P[k + 2] - c[2]) < 0) S.frame(-1);
  }
  const lent = new Float32Array(W * H);
  for (let q = 0; q < 340; q++) {
    const j0 = (r() * H) | 0,
      i0 = (r() * W) | 0,
      la = r.range(0.00035, 0.0006),
      lb = r.range(0.00035, 0.0006),
      k0 = r.range(0.5, 1);
    if (noise(j0 * 0.02, i0 * 0.1, 5) < 0.35) continue;
    for (let dj = -3; dj <= 3; dj++)
      for (let di = -3; di <= 3; di++) {
        const j = j0 + dj;
        if (j < 0 || j >= H) continue;
        const d = Math.hypot((di * S.dx[j]) / lb, (dj * S.dy) / la);
        const k = j * W + ((i0 + di + W) % W);
        lent[k] = Math.max(lent[k], k0 * ss(1.3, 0.3, d));
      }
  }
  for (let j = 0; j < H; j++) {
    const m = j * S.dy,
      u = U[j],
      f = u * T.n,
      ci = Math.min(T.n - 1, f | 0),
      base = mix3(C0[ci], C0[ci + 1], f - ci),
      circ = S.dx[j] * W;
    const near = nodes.filter((n) => Math.abs(n.m - m) < 0.012),
      young = ss(0.55, 1, u);
    for (let i = 0; i < W; i++) {
      const a = (i / W) * TAU,
        k = j * W + i,
        ca = Math.cos(a),
        sa = Math.sin(a);
      const n1 = fbm(ca * 1.5, m * 30, sa * 1.5, 3),
        stri = noise(ca * 7, m * 90, sa * 7),
        stri2 = noise(ca * 12 + 4, m * 250, sa * 12),
        fine = noise(ca * 10, m * 1500, sa * 10);
      const lump = noise(ca * 3, m * 220, sa * 3),
        ridge = 1 - Math.abs(2 * noise(ca * 5 + 2, m * 140, sa * 5) - 1);
      const coarse = noise(ca * 2.2 + 11, m * 160, sa * 2.2),
        fleck = noise(ca * 4 + 3, m * 420, sa * 4);
      let h =
        (stri - 0.5) * 0.0003 +
        (stri2 - 0.5) * 0.00016 +
        (fine - 0.5) * 0.00005 +
        (lump - 0.5) * 0.0004 +
        (fleck - 0.5) * 0.00025 +
        (ridge - 0.5) * 0.0003 * (1 - 0.5 * young);
      const split =
        ss(0.85, 1, 1 - Math.abs(2 * noise(ca * 4 + 9, m * 70, sa * 4) - 1)) * (1 - 0.6 * young) * ss(0.35, 0.55, n1);
      h -= split * 0.00025;
      let col = mul(
        base,
        (0.65 + 0.7 * n1) *
          (0.78 + 0.44 * stri) *
          (0.8 + 0.4 * lump) *
          (0.8 + 0.4 * coarse) *
          (0.85 + 0.3 * fleck) *
          (0.88 + 0.24 * ridge) *
          (0.9 + 0.2 * fine) *
          (1 - 0.4 * split),
      );
      col = mix3(col, [col[0] * 0.92, col[1] * 1.06, col[2] * 0.9], (0.2 + 0.8 * young) * 0.8);
      const grey = ss(0.5, 0.7, fbm(ca * 1.2 + 30, m * 18, sa * 1.2, 2)) * (1 - young);
      const lum = 0.3 * col[0] + 0.6 * col[1] + 0.1 * col[2];
      col = mix3(col, [lum * 1.25, lum * 1.22, lum * 1.15], grey * 0.3);
      let rough = 0.78 + 0.1 * (stri - 0.5) - 0.1 * young,
        occ = 1;
      const L = lent[k];
      h += L * 0.0002;
      col = mix3(col, [0.09, 0.078, 0.058], L * 0.7);
      for (const n of near) {
        const x0 = wrapA(a - n.a),
          dm = m - n.m - n.tilt * Math.cos(x0) - 0.0003 * Math.sin(a * 3 + n.ph);
        const brk = 0.65 + 0.35 * ss(0.3, 0.6, noise(ca * 2 + n.ph, n.m * 50, sa * 2)),
          lip = gauss((dm - 0.0016) / 0.0008) * brk,
          crease = gauss((dm - 0.0003) / 0.0006) * brk;
        h += (0.0004 * lip - 0.00025 * crease) * n.k;
        col = mix3(col, mul(col, 1.6), lip * 0.75);
        col = mul(col, 1 - 0.5 * crease);
        occ = Math.min(occ, 1 - 0.25 * crease);
        col = mix3(col, [col[0] * 1.1, col[1] * 0.95, col[2] * 0.85], gauss(dm / 0.004) * 0.6);
        if (n.scar != null) {
          const x = (wrapA(a - n.scar) / TAU) * circ,
            y = m - n.m + 0.0022,
            R0 = Math.min(0.0026, RAD[j] * 0.85);
          const sh =
            Math.hypot(x / (R0 * (1 + 0.25 * clamp(y / R0, -1, 1))), y / (R0 * 0.85)) +
            0.12 * gauss(x / (R0 * 0.3)) * (y > 0 ? 1 : 0);
          if (sh < 1.6) {
            const inside = ss(1.05, 0.85, sh),
              rim = gauss((sh - 1.05) / 0.14),
              ang = Math.atan2(y, x);
            const dots = gauss((sh - 0.55) / 0.12) * ss(0.3, 0.8, Math.cos(ang * 7 + n.ph));
            h += 0.00022 * rim + 0.00008 * inside + 0.00012 * dots;
            col = mix3(col, mul(mix3(col, [0.07, 0.052, 0.036], 0.5), 0.85 + 0.3 * fine), inside * 0.7);
            col = mix3(col, [0.03, 0.022, 0.015], dots * 0.25);
            col = mul(col, 1 + 0.15 * rim);
            rough = mix(rough, 0.9, inside);
          }
        }
        if (n.fruit != null) {
          const x = (wrapA(a - n.fruit) / TAU) * circ,
            sh = Math.hypot(x, m - n.m) / 0.0022;
          if (sh < 1.6) {
            const inside = ss(1.05, 0.8, sh),
              rim = gauss((sh - 1.05) / 0.15);
            h += 0.0003 * rim - 0.0002 * inside;
            col = mix3(col, mul([0.1, 0.085, 0.06], 0.8 + 0.4 * fine), inside * 0.9);
          }
        }
      }
      S.h[k] = h;
      S.C[k * 3] = col[0] * K.gain;
      S.C[k * 3 + 1] = col[1] * K.gain;
      S.C[k * 3 + 2] = col[2] * K.gain;
      S.R[k] = rough;
      S.O[k] = occ;
    }
  }
  const maps = S.bake({ range: 0.0006, reach: 10, occ: 2.0, soft: 5 });
  const M = new Mesh(levels, 1 << 16);
  const err = S.emit(
    M,
    1,
    [
      [2, 2],
      [4, 4],
      [4, 8],
      [8, 8],
      [8, 16],
    ].slice(0, levels),
    (p, s) => twigBind(T, U[Math.round(s * (H - 1))]),
    [total, maps.range, 0],
  );
  const surf = (m, a) => {
    const j = clamp(Math.round(m / S.dy), 0, H - 1),
      i = ((Math.round((a / TAU) * W) % W) + W) % W,
      k = (j * W + i) * 3;
    return [S.Q[k], S.Q[k + 1], S.Q[k + 2]];
  };
  const bud = (o, d, L, R0, steps, green = 0.5) => {
    const A = perp(Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], d),
      B = cross(d, A),
      ph = r() * 6;
    piece(
      M,
      12,
      8,
      (u, v) => {
        const a = u * TAU,
          e = add(mul(A, Math.cos(a)), mul(B, Math.sin(a)));
        const sc = (u * 3 + v * 1.5 + ph) % 1,
          edge = ss(0.75, 1, sc);
        const rad =
          R0 * (v < 0.3 ? 0.85 + (0.15 * v) / 0.3 : Math.max(0, 1 - ((v - 0.3) / 0.7) ** 1.3) ** 0.9) * (1 + 0.1 * sc) +
          1e-5;
        const c = mix3(
          mix3([0.045, 0.036, 0.022], [0.05, 0.052, 0.024], green * (1 - edge)),
          [0.065, 0.042, 0.022],
          edge * 0.8,
        );
        return { p: mad(mad(o, d, L * v - L * 0.2), e, rad), c, ao: 0.75 + 0.25 * v - 0.1 * edge, e: [2, 0.7, 0, 0] };
      },
      steps,
      { wrap: true, out: (p) => sub(p, mad(o, d, L * 0.3)) },
    );
  };
  const st = [2, 4, 4, 0, 0].slice(0, levels);
  for (const n of nodes) {
    M.bind = twigBind(T, n.u);
    const F = frameAt(n.u),
      g = girth(n.u);
    if (n.scar != null) {
      const o = surf(n.m + 0.0012, n.scar),
        d = norm(add(mul(dirAt(F, n.scar), 0.6), mul(F[0], 1.0)));
      bud(o, d, g * 1.6, g * 0.55, st, 0.3 + 0.5 * n.u);
    }
    for (const gr of n.grow)
      if (!gr.fig && n.scar == null && r() < 0.6) {
        const a = angOf(n.u, gr.d) * 0.6,
          o = surf(n.m + 0.003, a);
        bud(o, norm(add(dirAt(F, a), mul(F[0], 1.3))), g * 1.5, g * 0.5, st, 0.6);
      }
  }
  {
    M.bind = twigBind(T, 1);
    const F = frameAt(1);
    bud(path(0.995), norm(add(F[0], [0, 0.25, 0.1])), 0.011, girth(1) * 1.0, [1, 2, 4, 4, 4].slice(0, levels), 0.8);
  }
  {
    M.bind = twigBind(T, T.uT);
    const d = norm(sub(T.hangEnd, T.knot)),
      A = perp([1, 0, 0], d),
      B = cross(d, A),
      L = len(sub(T.hangEnd, T.knot)) + 0.0004;
    piece(
      M,
      16,
      6,
      (u, v) => {
        const a = u * TAU,
          e = add(mul(A, Math.cos(a)), mul(B, Math.sin(a))),
          cap = ss(0.7, 1, v);
        const rad = mix(0.0032, 0.0026, ss(0, 0.7, v)) * Math.sqrt(Math.max(0, 1 - cap * cap)) + 1e-5;
        return {
          p: mad(mad(T.knot, d, L * Math.min(1, v / 0.7) + 0.0002 * cap), e, rad),
          c: mix3([0.045, 0.04, 0.022], [0.1, 0.085, 0.06], cap),
          ao: 0.8,
          e: [2, 0.8, 0, 0],
        };
      },
      [1, 2, 2, 4, 4].slice(0, levels),
      { wrap: true, out: (p) => sub(p, T.knot) },
    );
  }
  return { M, maps, err, sheet: S, nodes, total };
}
