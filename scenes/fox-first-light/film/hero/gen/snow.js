import {
  TAU,
  PI,
  clamp,
  sat,
  lerp,
  sstep,
  rng,
  add,
  sub,
  mul,
  dot,
  cross,
  len,
  norm,
  UP,
  noise3,
  fbm3,
  MAT,
  grid,
} from './core.js';
import { SNOW_C } from './mesh.js';

export function limbSnow(M, A, s0, s1, o = {}) {
  const C = A.C,
    sd = o.seed ?? A.seed * 50,
    step = o.step ?? 0.05,
    nc = o.nc ?? 5,
    amt = o.amt ?? 1;
  let prev = -1,
    pa = 0;
  const v0 = M.n,
    i0 = M.ni;
  for (let s = s0; s <= s1; s += step) {
    const f = C.at(s),
      flat = 1 - Math.abs(f.d[1]);
    let a =
      amt *
      sstep(0.18, 0.5, flat) *
      sstep(-0.1, 0.35, noise3(s * 2.2, sd, 0.5) + 0.4 * noise3(s * 6, sd, 7.5) + (o.bias ?? 0.1) - 0.12) *
      sstep(s0, s0 + 0.2, s) *
      sstep(s1, s1 - 0.3, s);
    if (o.fn) a *= o.fn(s, f);
    const side = norm([f.d[2], 0, -f.d[0]]);
    let up = cross(side, f.d);
    if (up[1] < 0) up = mul(up, -1);
    const r = f.r * (o.rk ?? 1),
      H = Math.min((o.max ?? 0.035) * 0.8, r * (o.k ?? 0.7) * 0.8) * a * (0.8 + 0.5 * noise3(s * 9, sd, 3));
    const base = M.n,
      on = a > 0.05 ? 1 : 0;
    if (!on && !pa) {
      prev = -1;
      continue;
    }
    for (let k = 0; k <= nc; k++) {
      const u = (k / nc) * 2 - 1,
        e = Math.abs(u),
        an = u * (0.75 + 0.35 * noise3(s * 6, sd + (u > 0 ? 9 : 1), 2)) * lerp(0.4, 1, a);
      const prof = Math.sqrt(Math.max(0, 1 - e * e));
      const lat = Math.sin(an) * r * 1.02,
        ver = Math.cos(an) * r + (k === 0 || k === nc || !on ? -r * 0.25 - 0.003 : H * prof + 0.002);
      const p = add(add(f.p, side, lat), up, ver);
      const vi = M.v(p[0], p[1], p[2], SNOW_C[0], SNOW_C[1], SNOW_C[2], 0.6, 0.95, MAT.SNOW, s, u, H * prof, 0, 0, 0);
      M.W[vi] = lerp(A.sway0 || 0, A.sway1 || 0, s / A.L);
    }
    if (prev >= 0) for (let k = 0; k < nc; k++) M.quad(prev + k, prev + k + 1, base + k + 1, base + k);
    prev = base;
    pa = on;
  }
  M.smooth(v0, i0);
  let sy = 0;
  for (let i = v0; i < M.n; i++) sy += M.N[i * 3 + 1];
  if (sy < 0) {
    for (let i = v0 * 3; i < M.n * 3; i++) M.N[i] = -M.N[i];
    for (let i = i0; i < M.ni; i += 3) {
      const t = M.I[i + 1];
      M.I[i + 1] = M.I[i + 2];
      M.I[i + 2] = t;
    }
  }
}

export function drift(M, o) {
  const { cx = 0, cz = 0, ex, ez, cs, dist } = o,
    sd = o.seed ?? 3;
  const nx = Math.ceil((2 * ex) / cs),
    nz = Math.ceil((2 * ez) / cs);
  const wind = M.wind || o.wind || [0.8, 0.6],
    wl = Math.hypot(wind[0], wind[1]),
    wx = wind[0] / wl,
    wz = wind[1] / wl;
  const reach = o.reach ?? 0.8,
    hgt = o.height ?? 0.08;
  const Hh = new Float32Array((nx + 1) * (nz + 1)),
    Dd = new Float32Array(Hh.length);
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const x = cx - ex + i * cs,
        z = cz - ez + j * cs,
        d = dist(x, z),
        q = j * (nx + 1) + i;
      Dd[q] = d;
    }
  const D_ = (i, j) => Dd[clamp(j, 0, nz) * (nx + 1) + clamp(i, 0, nx)];
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const x = cx - ex + i * cs,
        z = cz - ez + j * cs,
        q = j * (nx + 1) + i,
        d = Dd[q];
      if (d > reach * 2.5 + 0.5 && !o.extra) {
        Hh[q] = M.field ? 0 : -0.03;
        continue;
      }
      const gx = D_(i + 1, j) - D_(i - 1, j),
        gz = D_(i, j + 1) - D_(i, j - 1),
        gl = Math.hypot(gx, gz) || 1;
      const lee = (gx * wx + gz * wz) / gl;
      const nz1 = noise3(x * 0.9, sd, z * 0.9),
        nz2 = noise3(x * 2.7, sd + 5, z * 2.7),
        nz3 = noise3(x * 8, sd + 9, z * 8);
      const R = reach * (0.7 + 0.45 * nz1 + 0.5 * Math.max(0, lee) * (o.tail ?? 0.8));
      const t = Math.max(0, d) / R;
      let h = hgt * (1 + 0.5 * nz1 + 0.35 * lee) * Math.pow(sat(1 - t), 2.0);
      const well = (o.well ?? 0.5) * sat(0.4 - lee * 0.8 + nz2 * 0.6);
      h -= hgt * well * 0.9 * Math.exp(-((Math.max(0, d) / (o.wellW ?? 0.12)) ** 2));
      h += hgt * 0.25 * well * Math.exp(-(((d - (o.wellW ?? 0.12) * 1.8) / 0.15) ** 2));
      h += (0.012 * nz2 + 0.004 * nz3) * sat(1 - t) * (o.rough ?? 1);
      if (o.extra) h += o.extra(x, z, d);
      const rim = Math.min(i, j, nx - i, nz - j) * cs;
      h = h * sstep(0, 0.3, rim);
      if (M.field) {
        Hh[q] = o.solid ? h : h * (1 - sstep(0.8, 1.2, t));
        continue;
      }
      h -= 0.03 * sstep(0.75, 1.15, t) + 0.03 * (1 - sstep(0, 0.15, rim));
      if (d < -0.05 && !o.solid) h = Math.max(h, 0.0);
      Hh[q] = h;
    }
  const W = nx + 1;
  if (M.field) {
    Object.assign(M.field, { x0: cx - ex, z0: cz - ez, nx: nx + 1, nz: nz + 1, cs, H: Hh, D: Dd });
    return;
  }
  grid(
    M,
    nx,
    nz,
    (u, v, i, j) => {
      const q = j * W + i,
        x = cx - ex + i * cs,
        z = cz - ez + j * cs;
      return M.v(
        x,
        Hh[q],
        z,
        SNOW_C[0],
        SNOW_C[1],
        SNOW_C[2],
        0.6,
        o.solid ? 0.95 : lerp(0.72, 1, sstep(0, 0.35, Dd[q])),
        MAT.GROUND,
        x,
        z,
        Math.max(0, Hh[q]),
        0,
        0,
        0,
      );
    },
    {
      flip: true,
      skip: (i, j) => {
        const q = j * W + i;
        return (
          (Hh[q] < -0.02 && Hh[q + 1] < -0.02 && Hh[q + W] < -0.02 && Hh[q + W + 1] < -0.02) ||
          (!o.solid && Dd[q] < -0.12 && Dd[q + 1] < -0.12 && Dd[q + W] < -0.12 && Dd[q + W + 1] < -0.12)
        );
      },
    },
  );
}

function faceUp(M, v0, i0) {
  M.smooth(v0, i0);
  let sy = 0;
  for (let i = v0; i < M.n; i++) sy += M.N[i * 3 + 1];
  if (sy < 0) {
    for (let i = v0 * 3; i < M.n * 3; i++) M.N[i] = -M.N[i];
    for (let i = i0; i < M.ni; i += 3) {
      const t = M.I[i + 1];
      M.I[i + 1] = M.I[i + 2];
      M.I[i + 2] = t;
    }
  }
}
const sv = (M, x, y, z, ao, u, v, th) =>
  M.v(x, y, z, SNOW_C[0], SNOW_C[1], SNOW_C[2], 0.6, ao, MAT.SNOW, u, v, th, 0, 0, 0);

export function capSlabs(L, seed, o = {}) {
  const R = rng(seed * 7 + 11),
    out = [];
  let s = (o.s0 ?? 0.1) + R.range(0, 0.25);
  const s1 = o.s1 ?? L - 0.05,
    k = o.k ?? 1;
  while (s < s1 - 0.15) {
    const len = Math.min(s1 - s, (R() < 0.2 ? R.range(0.3, 0.55) : R.range(0.9, 2.0)) * k);
    const slump = R() < 0.3 ? R.sign() * R.range(0.2, 0.4) : R.gauss() * 0.06;
    const end = () => (R() < 0.55 ? R.range(0.02, 0.06) : R.range(0.12, 0.3));
    out.push({
      s0: s,
      s1: s + len,
      d: R.range(0.7, 1.3),
      w: [R.range(0.95, 1.3), R.range(0.95, 1.3)],
      slump,
      e: [end(), end()],
      skew: [R.gauss() * 0.12, R.gauss() * 0.12],
      sd: R() * 50,
      over: R.range(0.2, 1),
    });
    const g = R();
    s += len + (g < 0.35 ? R.range(0.03, 0.08) : g < 0.9 ? R.range(0.12, 0.3) : R.range(0.35, 0.55)) * k;
  }
  return out;
}

export function logCap(M, A, surf, slabs, o = {}) {
  const C = A.C,
    step = o.step ?? 0.04,
    nc = o.nc ?? 14,
    H0 = o.depth ?? 0.1;
  const cap = M.caps ? { A, surf, slabs, o, v0: M.n, v1: M.n } : null;
  if (cap) M.caps.push(cap);
  for (const S of slabs) {
    const L = S.s1 - S.s0,
      ns = Math.max(3, Math.ceil(L / step)),
      v0 = M.n,
      i0 = M.ni,
      sd = S.sd;
    const rows = [];
    for (let i = 0; i <= ns; i++) {
      const t = i / ns,
        s = lerp(S.s0, S.s1, t),
        f = C.at(s);
      const side = norm([f.d[2], 0, -f.d[0]]);
      let up = cross(side, f.d);
      if (up[1] < 0) up = mul(up, -1);
      const th0 = Math.atan2(dot(up, f.v), dot(up, f.u)),
        tg = [
          -f.u[0] * Math.sin(th0) + f.v[0] * Math.cos(th0),
          -f.u[1] * Math.sin(th0) + f.v[1] * Math.cos(th0),
          -f.u[2] * Math.sin(th0) + f.v[2] * Math.cos(th0),
        ],
        sg = dot(side, tg) > 0 ? 1 : -1;
      const rr = [];
      for (let k = 0; k <= 8; k++) rr.push(surf(s, th0 + sg * (k / 4 - 1) * 1.8));
      rows.push({ s, t, f, side, up, rr });
    }
    const w = Math.max(1, Math.round(0.1 / step));
    const amt = o.amount || (() => 1);
    for (let i = 0; i <= ns; i++) {
      const { s, t, f, side, up } = rows[i];
      const sw = noise3(s * 4.5 + noise3(s * 2, sd, 8), sd, 2) * 1.6;
      const lump = Math.max(
        0.45,
        1 +
          0.3 * noise3(s * 2, sd, 1) +
          (o.swell ? 0.2 : 0.12) * sw +
          0.12 * noise3(s * 6, sd, 4) +
          0.08 * noise3(s * 15, sd, 6),
      );
      const H = H0 * S.d * lump * amt(s, f);
      const half = [0, 1].map((q) =>
        clamp(
          S.w[q] *
            (1 +
              0.25 * noise3(s * 3, sd + q * 7, 9) +
              0.12 * noise3(s * 10, sd + q * 7, 3) +
              (step < 0.04 ? 0.1 * noise3(s * 30, sd + q * 7, 5) : 0)),
          0.4,
          1.5,
        ),
      );
      for (let k = 0; k <= nc; k++) {
        const u = (k / nc) * 2 - 1,
          e = Math.abs(u);
        const rag = 0.05 * noise3(u * 3, sd, 11);
        const d0 = s - S.s0 - Math.abs(S.skew[0]) - S.skew[0] * u + rag,
          d1 = S.s1 - s - Math.abs(S.skew[1]) - S.skew[1] * u - rag;
        const endK = (d, E) => (E < 0.08 ? sat(d / E) * 0.85 + 0.15 * sat(d / 0.2) : Math.sqrt(sat(d / E)));
        const ek = i === 0 || i === ns ? 0 : Math.min(endK(d0, S.e[0]), endK(d1, S.e[1]));
        const an = S.slump + u * half[u > 0 ? 1 : 0] * lerp(0.6, 1, ek);
        const kk = clamp(Math.round((an / 1.8 + 1) * 4), 0, 8);
        let r = 0,
          rm = 0;
        for (let q = -w; q <= w; q++) {
          const v = rows[clamp(i + q, 0, ns)].rr[kk];
          r += v;
          rm = Math.max(rm, v);
        }
        r = lerp(r / (2 * w + 1), rm, 0.6);
        const prof = Math.pow(Math.max(0, 1 - e ** 3), 0.55);
        const edge = k === 0 || k === nc;
        const th = H * prof * ek * (1 + 0.15 * noise3(s * 8, u * 2.5, sd));
        const bulge = th * (0.4 + 0.5 * S.over) * (0.6 + 0.6 * e);
        const lat = Math.sin(an) * (r + bulge),
          ver = Math.cos(an) * (r + bulge * 0.3) + th * 0.75 * sstep(1.7, 0.6, Math.abs(an));
        const sink = edge || ek <= 0.01 ? Math.min(0.025, f.r * 0.25) : 0;
        const p = add(add(f.p, side, lat * (edge ? 0.95 : 1)), up, ver - sink);
        sv(M, p[0], p[1], p[2], lerp(0.82, 1, sat(prof * 1.5)), s, u * 0.3, th);
      }
      if (i > 0)
        for (let k = 0; k < nc; k++) {
          const b = v0 + (i - 1) * (nc + 1) + k;
          M.quad(b, b + 1, b + nc + 2, b + nc + 1);
        }
    }
    faceUp(M, v0, i0);
  }
  if (cap) cap.v1 = M.n;
}

export function lump(M, p, rx, ry, rz, rot, seed, n = 10, o = {}) {
  const c = Math.cos(rot),
    sn = Math.sin(rot),
    nv = Math.max(3, n >> 1),
    flat = o.flat ?? 0.6;
  grid(
    M,
    n,
    nv,
    (u, v) => {
      const a = (u % 1) * TAU,
        b = (lerp(-0.35, 1, v) * PI) / 2,
        ca = Math.cos(a),
        sa = Math.sin(a),
        cb = Math.cos(b),
        sb = Math.sin(b);
      const k = 1 + 0.22 * noise3(ca * 1.3 + seed, sb * 1.3, sa * 1.3) + 0.08 * noise3(ca * 4, sb * 4 + seed, sa * 4);
      const q = Math.sign(cb) * Math.pow(Math.abs(cb), flat + 0.4);
      const x = ca * q * rx * k,
        z = sa * q * rz * k,
        y = Math.sign(sb) * Math.pow(Math.abs(sb), 1.2 - flat * 0.5) * ry * k;
      return sv(M, p[0] + x * c - z * sn, p[1] + y, p[2] + x * sn + z * c, lerp(0.8, 1, sat(v * 2)), u, v, ry);
    },
    { wrap: true, flip: true },
  );
}

export function limbRuns(at, s0, s1, seed, o = {}) {
  const R = rng(((seed * 1e7) | 0) + 17),
    ds = 0.1,
    n = Math.max(1, Math.ceil((s1 - s0) / ds));
  const tilt = o.tilt ?? 0.56,
    minRun = o.minRun ?? 0.45,
    keep = o.keep ?? 1;
  const ok = new Uint8Array(n + 1);
  for (let i = 0; i <= n; i++) {
    const f = at(Math.min(s1, s0 + i * ds));
    ok[i] = Math.abs(f.d[1]) < tilt && f.r > (o.minR ?? 0.008) ? 1 : 0;
  }
  for (let i = 1; i < n; i++)
    if (!ok[i] && ok[i - 1]) {
      let j = i;
      while (j <= n && !ok[j]) j++;
      if (j <= n && j - i <= 2) for (let q = i; q < j; q++) ok[q] = 1;
      i = j;
    }
  const spans = [];
  for (let i = 0; i <= n; i++) {
    if (!ok[i]) continue;
    let j = i;
    while (j < n && ok[j + 1]) j++;
    const a = s0 + i * ds,
      b = Math.min(s1, s0 + j * ds);
    if (b - a >= minRun) spans.push([a, b]);
    i = j;
  }
  spans.sort((p, q) => q[1] - q[0] - (p[1] - p[0]));
  const runs = [];
  for (let [a, b] of spans.slice(0, 2)) {
    if (keep < 1 && R() > keep) continue;
    const L = b - a;
    if (L > 1.2) {
      a += R.range(0, 0.12) * L;
      b -= R.range(0, 0.15) * L;
    }
    let s = a;
    while (b - s >= minRun && runs.length < 3) {
      let len = b - s;
      const want = R.range(0.9, 3.0) * (o.k ?? 1);
      if (len > want + minRun + 0.15) len = Math.max(minRun, Math.min(want, len - minRun - 0.2));
      else if (len > 1.6 && R() < 0.5) len *= R.range(0.4, 0.65);
      else if (len > 3.2 * (o.k ?? 1)) len = 3.0 * (o.k ?? 1);
      runs.push({
        s0: s,
        s1: s + len,
        d: R.range(0.75, 1.2),
        sd: R() * 60,
        e: [R.range(0.08, 0.3) * Math.min(1, len), R.range(0.12, 0.45) * Math.min(1, len)],
        w: R.range(0.95, 1.25),
        off: R.gauss() * 0.12,
      });
      s += len + R.range(0.12, 0.45);
    }
  }
  runs.sort((p, q) => p.s0 - q.s0);
  const forks = o.forks || [];
  const depth = (s) => {
    for (const q of runs) {
      if (s < q.s0 || s > q.s1) continue;
      const e = Math.sqrt(sat((s - q.s0) / q.e[0])) * Math.sqrt(sat((q.s1 - s) / q.e[1]));
      let v = q.d * Math.max(0.35, 1 + 0.38 * noise3(s * 1.6, q.sd, 1) + 0.16 * noise3(s * 4.5, q.sd, 5));
      for (const f of forks) {
        const x = (s - f) / 0.22;
        if (x > -2.5 && x < 2.5) v *= 1 + 0.5 * Math.exp(-x * x);
      }
      return v * e;
    }
    return 0;
  };
  return { runs, depth };
}

export function limbLoad(M, A, plan, o = {}) {
  const C = A.C,
    step = o.step ?? 0.12,
    nc = o.nc ?? 4,
    amt = o.amt ?? 1,
    max = o.max ?? 0.06,
    k = o.k ?? 0.8;
  for (const q of plan.runs) {
    const L = q.s1 - q.s0,
      ns = Math.max(4, Math.ceil(L / step)),
      v0 = M.n,
      i0 = M.ni;
    for (let i = 0; i <= ns; i++) {
      const t = i / ns,
        s = lerp(q.s0, q.s1, lerp(t, 0.5 - 0.5 * Math.cos(PI * t), 0.5)),
        f = C.at(s);
      const side = norm([f.d[2], 0, -f.d[0]]);
      let up = cross(side, f.d);
      if (up[1] < 0) up = mul(up, -1);
      const a = i === 0 || i === ns ? 0 : plan.depth(s);
      const r = f.r * 1.04,
        H = Math.min(max * 1.3, Math.min(max, r * k) * a * amt);
      const w = q.w * (1 + 0.2 * noise3(s * 2.5, q.sd, 9)) * lerp(0.55, 1, sat(a * 1.5)),
        off = q.off + 0.15 * noise3(s * 1.3, q.sd, 3);
      const sw = lerp(A.sway0 || 0, A.sway1 || 0, s / A.L);
      for (let c = 0; c <= nc; c++) {
        const u = (c / nc) * 2 - 1,
          e = Math.abs(u),
          edge = c === 0 || c === nc;
        const an = off + u * w,
          prof = Math.pow(Math.max(0, 1 - e * e), 0.6);
        const th = H * prof;
        const bulge = th * 0.45;
        let lat = Math.sin(an) * (r + bulge),
          ver = Math.cos(an) * r + th * 0.85;
        if (edge || a <= 0) {
          lat *= 0.93;
          ver = Math.cos(an) * r * 0.93 - r * 0.12 - 0.002;
        }
        const p = add(add(f.p, side, lat), up, ver);
        const vi = sv(M, p[0], p[1], p[2], lerp(0.88, 1, sat(prof * 1.4)), s, u * 0.1, th);
        M.W[vi] = sw;
      }
      if (i > 0)
        for (let c = 0; c < nc; c++) {
          const b = v0 + (i - 1) * (nc + 1) + c;
          M.quad(b, b + 1, b + nc + 2, b + nc + 1);
        }
    }
    faceUp(M, v0, i0);
  }
}
