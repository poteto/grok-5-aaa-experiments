import {
  TAU,
  PI,
  clamp,
  sat,
  lerp,
  sstep,
  angd,
  rng,
  ihash,
  add,
  sub,
  mul,
  dot,
  cross,
  len,
  norm,
  mix3,
  UP,
  noise3,
  MAT,
  grid,
} from './core.js';
import { radial, thetaOf, WHITE, SNOW_C } from './mesh.js';

export function furrows(seed, r, o = {}) {
  const R = rng(((seed * 1e6) | 0) + 3),
    N = Math.max(6, Math.round((TAU * r) / (o.w ?? 0.06))),
    out = { h: 1 },
    F = [];
  for (let i = 0; i < N; i++)
    F.push({
      x: i + R.range(-0.3, 0.3),
      w: R.range(0.6, 1.4),
      o: R() * 90,
      top: R.range(0.7, 1),
      ck: R.range(0.18, 0.4),
    });
  const pos = (i, s) => {
    const f = F[((i % N) + N) % N];
    return f.x + (i - (((i % N) + N) % N)) + 0.45 * noise3(f.o, s * 1.8, 0.5) + 0.12 * noise3(f.o, s * 8, 3.5);
  };
  return (th, s) => {
    let x = (th / TAU) % 1;
    if (x < 0) x += 1;
    x *= N;
    const c = Math.floor(x);
    let l = -9,
      rr = 99,
      il = c;
    for (let i = c - 1; i <= c + 2; i++) {
      const p = pos(i, s);
      if (p <= x && p > l) {
        l = p;
        il = i;
      }
      if (p > x && p < rr) rr = p;
    }
    if (l < -8) l = x - 1;
    if (rr > 98) rr = x + 1;
    const A = F[((il % N) + N) % N],
      B = F[(((il + 1) % N) + N) % N];
    const wa = 0.3 * A.w * (0.3 + 1.2 * sstep(-0.5, 0.5, noise3(A.o, s * 2.5, 7))),
      wb = 0.3 * B.w * (0.3 + 1.2 * sstep(-0.5, 0.5, noise3(B.o, s * 2.5, 7)));
    let h = sstep(0, 1, Math.min((x - l) / wa, (rr - x) / wb)) * A.top;
    const y = s / A.ck + A.o + (x - l) * 0.3,
      fy = y - Math.floor(y),
      on = ihash(il, Math.floor(y), 5);
    if (on > 0.5) h *= 0.55 + 0.45 * sstep(0, 0.12, Math.min(fy, 1 - fy));
    out.h = h * (0.9 + 0.15 * noise3(x * 2, s * 14, 1));
    return out;
  };
}

export function rootFlare(seed, r, k = 1, n = 0) {
  const R = rng(seed * 31 + 7),
    L = [];
  n = n || R.int(5, 7);
  let a = R() * TAU;
  for (let i = 0; i < n; i++) {
    a += (TAU / n) * R.range(0.7, 1.3);
    L.push({
      a,
      w: R.range(0.2, 0.34),
      k: R.range(0.6, 1.3),
      h: R.range(0.16, 0.34) * (0.6 + r * 2.5),
      tw: R.gauss() * 0.5,
    });
  }
  const reach = r * 0.9 * k;
  const f = (th, y) => {
    if (y > 1.6) return 0;
    const yy = Math.max(y, -0.08);
    let b = 0,
      g = 0;
    for (const l of L) {
      const da = Math.abs(angd(th, l.a + l.tw * yy)) / (l.w * (1 + 0.6 * Math.exp(-Math.max(0, yy) / 0.12)));
      if (da > 3) continue;
      const prof = Math.exp(-da * da * 1.3) * 0.7 + Math.exp(-da * 1.8) * 0.3;
      const v = l.k * prof * Math.exp(-Math.max(0, yy) / l.h);
      b += v;
      g = Math.max(g, prof);
    }
    f.crest = g;
    return reach * (0.16 * Math.exp(-Math.max(0, yy) / (0.25 + r)) + 0.85 * b);
  };
  f.crest = 0;
  f.lobes = L;
  f.reach = reach;
  return f;
}

export const faceTh = (A, s, face, off = 0) => thetaOf(A.C.at(s), [face[0], 0, face[1]]) + off;

export function peel(M, A, rad, s, th, w, h, R, o = {}) {
  const C = A.C,
    f0 = C.at(s),
    r = Math.max(0.03, f0.r),
    sg = o.sg ?? R.sign(),
    sd = R() * 90;
  const nu = o.nu ?? 10,
    nv = o.nv ?? clamp(Math.round(h / 0.02), 3, 6);
  const lift = o.lift ?? R.range(0.3, 0.7),
    roll = o.roll ?? R.range(3, 6);
  const inner = o.inner || mix3([0.55, 0.42, 0.32], [0.48, 0.39, 0.32], R()),
    outer = o.outer || mix3(WHITE, [0.52, 0.5, 0.47], R() * 0.8);
  const tongues = R.int(1, 2),
    tear = R.range(0.05, 0.2),
    skew = R.gauss() * 0.25,
    sag = o.sag ?? R.range(0, 0.25) * w;
  const base = rad(s, th);
  const P = [];
  for (let j = 0; j <= nv; j++) {
    const v = j / nv,
      row = [];
    const tg = Math.abs(Math.sin(v * PI * tongues + sd));
    const lenK = 1 - tear * (1 - tg) * 1.2 - 0.12 * Math.abs(noise3(v * 9, sd, 3));
    const W = w * Math.max(0.5, lenK) * (0.85 + 0.15 * Math.sin(v * PI));
    let x = 0,
      y = -0.003,
      an = 0.05;
    const dl = W / nu,
      rk = roll * (0.7 + 0.6 * v);
    for (let i = 0; i <= nu; i++) {
      const t = i / nu;
      const along =
        (v - 0.5) * h * (1 - 0.35 * t) +
        skew * x +
        noise3(t * 5, sd, j > nv / 2 ? 1 : 7) * h * 0.12 * Math.abs(v - 0.5) * 2 -
        sag * t * t;
      const ss = clamp(s + along, 0, C.L),
        ff = C.at(ss),
        a2 = th + (sg * x) / r;
      const rr = Math.max(rad(ss, a2), base * 0.97) + y + 0.002 + 0.0015 * noise3(t * 6, v * 4, sd);
      row.push(add(ff.p, radial(ff, a2), rr));
      an += (t < 0.4 ? lift / 0.4 : rk / 0.6) / nu;
      x += Math.cos(an) * dl;
      y += Math.sin(an) * dl;
    }
    P.push(row);
  }
  const k = R.range(0.85, 1.05);
  for (let side = 0; side < 2; side++) {
    const col = side ? inner : outer;
    const v0 = grid(
      M,
      nu,
      nv,
      (u, v, i, j) => {
        const p = P[j][i],
          m = k * (0.88 + 0.2 * noise3(u * 7, v * 3, sd)) * (side ? lerp(0.75, 1.05, u) : lerp(1, 0.85, u));
        return M.v(
          p[0],
          p[1],
          p[2],
          col[0] * m,
          col[1] * m,
          col[2] * m,
          0.6,
          lerp(0.6, 1, sat(u * 2.5)),
          MAT.PEEL,
          u * w + sd,
          v * h + sd * 0.37,
          side,
          u,
          v,
          0,
        );
      },
      { flip: (side === 1) !== sg < 0 },
    );
    if (side) for (let i = v0; i < M.n; i++) for (let c = 0; c < 3; c++) M.P[i * 3 + c] += M.N[i * 3 + c] * 0.0007;
  }
}

export function hang(M, p, ax, out, w, L, R, o = {}) {
  const nu = o.nu ?? 6,
    nv = o.nv ?? 3,
    sd = R() * 90,
    tw = R.gauss() * 0.9,
    cu = R.range(0.3, 1.2) * R.sign(),
    drift = R.gauss() * 0.15;
  const outer = o.outer || mix3([0.55, 0.53, 0.5], [0.45, 0.42, 0.38], R()),
    inner = o.inner || mix3([0.42, 0.32, 0.24], [0.36, 0.29, 0.23], R());
  const fray = [];
  for (let j = 0; j <= nv; j++) fray.push(R.range(0.75, 1));
  const side0 = norm(add(ax, UP, -ax[1]));
  const P = (u, v, j) => {
    const t = u * lerp(1, fray[j], u),
      a = tw * t,
      c = Math.cos(a),
      s = Math.sin(a);
    const sx = side0[0] * c - side0[2] * s,
      sz = side0[0] * s + side0[2] * c;
    const ww = w * (1 - 0.25 * t) * (1 + 0.15 * noise3(t * 5, sd, 1)),
      x = (v - 0.5) * ww,
      bend = cu * (v - 0.5) ** 2 * ww * 2 * t;
    const o1 = L * 0.25 * Math.sin(Math.min(1, t * 2.5) * PI * 0.5) * (o.lift ?? 1) - 0.006;
    return [
      p[0] + out[0] * o1 + sx * x - sz * bend + side0[0] * drift * L * t * t,
      p[1] + out[1] * o1 * 0.3 - L * t * (0.6 + 0.4 * t) * 0.95,
      p[2] + out[2] * o1 + sz * x + sx * bend + side0[2] * drift * L * t * t,
    ];
  };
  const k = R.range(0.85, 1.05);
  for (let side = 0; side < (o.one ? 1 : 2); side++) {
    const col = side ? inner : outer;
    const v0 = grid(
      M,
      nu,
      nv,
      (u, v, i, j) => {
        const q = P(u, v, j),
          m = k * lerp(0.8, 1.05, u);
        return M.v(
          q[0],
          q[1],
          q[2],
          col[0] * m,
          col[1] * m,
          col[2] * m,
          0.65,
          lerp(0.6, 1, sat(u * 2)),
          MAT.PEEL,
          u * L + sd,
          v * w + sd,
          side,
          u,
          v,
          0,
        );
      },
      { flip: side === 1 },
    );
    if (side) for (let i = v0; i < M.n; i++) for (let c = 0; c < 3; c++) M.P[i * 3 + c] += M.N[i * 3 + c] * 0.0008;
  }
}

export function stray(list, x, z, y, L, r, R, o = {}) {
  const rec = (pts, r0, r1) =>
    list.push({
      p: Float32Array.from(pts.flat()),
      n: pts.length,
      r0,
      r1,
      col: R(),
      keep: 0,
      sway: 0,
      dead: 1,
      lvl: 1,
      snow: 0,
      axis: 1,
      load: null,
      stray: 1,
    });
  const run = (x, z, a, L, r0, n) => {
    const pts = [],
      arch = (o.arch ?? 0.02) * R();
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      pts.push([x, y(x, z) + r0 * 0.6 + arch * Math.sin(t * PI) - (o.sink ?? 0.004), z, a]);
      a += R.gauss() * 0.22;
      x += (Math.cos(a) * L) / n;
      z += (Math.sin(a) * L) / n;
    }
    rec(
      pts.map((q) => q.slice(0, 3)),
      r0,
      r0 * 0.4,
    );
    return pts;
  };
  const pts = run(x, z, o.a ?? R() * TAU, L, r, 4);
  for (let i = R.int(1, 3); i > 0; i--) {
    const q = pts[R.int(1, 3)];
    run(q[0], q[2], q[3] + R.sign() * R.range(0.4, 0.9), L * R.range(0.25, 0.5), r * 0.55, 2);
  }
}

export function chips(M, R, n, pick, o = {}) {
  for (let i = 0; i < n; i++) {
    const p = pick(R);
    if (!p) continue;
    const sz = (o.size ?? 0.03) * (0.5 + 1.5 * R() ** 2),
      a = R() * TAU,
      c = Math.cos(a),
      s = Math.sin(a),
      el = R.range(1.2, 2.5),
      tilt = R.gauss() * 0.3;
    const q = R(),
      col = q < 0.45 ? [0.09, 0.08, 0.075] : q < 0.75 ? [0.36, 0.27, 0.2] : [0.52, 0.5, 0.47];
    const v0 = M.n,
      m = 5;
    M.v(p[0], p[1] + sz * 0.25, p[2], col[0], col[1], col[2], 0.8, 0.95, MAT.PEEL, a, a, 1, 0.3, 0.5, 0);
    M.setN(v0, 0, 1, 0);
    for (let k = 0; k < m; k++) {
      const b = (k / m) * TAU,
        rr = sz * R.range(0.6, 1.1),
        x = Math.cos(b) * rr * el,
        z = Math.sin(b) * rr;
      const vi = M.v(
        p[0] + x * c - z * s,
        p[1] + x * tilt - 0.004,
        p[2] + x * s + z * c,
        col[0] * 0.8,
        col[1] * 0.8,
        col[2] * 0.8,
        0.8,
        0.85,
        MAT.PEEL,
        a + x,
        a + z,
        1,
        0.8,
        0.5,
        0,
      );
      M.setN(vi, 0, 1, 0);
      M.tri(v0, v0 + 1 + ((k + 1) % m), v0 + 1 + k);
    }
  }
}
