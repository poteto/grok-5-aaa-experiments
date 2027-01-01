import { noise, clamp, sat, mix, sstep, TAU, frameOf } from '../corals/util.js';

const NA = 40,
  NT = 16,
  NC = (NT + 1) * NA,
  ST = 4;

export class Site {
  constructor(G) {
    Object.assign(this, G);
  }
  lk(A, x, z) {
    const M = this.map,
      n = M.n,
      x0 = clamp((((x - this.p[0]) / M.ext) * 0.5 + 0.5) * (n - 1), 0, n - 1.001),
      z0 = clamp((((z - this.p[2]) / M.ext) * 0.5 + 0.5) * (n - 1), 0, n - 1.001),
      i = x0 | 0,
      j = z0 | 0,
      k = j * n + i;
    return mix(mix(A[k], A[k + 1], x0 - i), mix(A[k + n], A[k + n + 1], x0 - i), z0 - j);
  }
  gy(x, z) {
    return this.lk(this.map.g, x, z);
  }
  ceil(x, z) {
    return this.lk(this.map.c, x, z);
  }
  free(x, z) {
    return this.lk(this.map.ok, x, z);
  }
}

const dirIn = (c, th, a) => {
  const s = Math.sin(th),
    k = Math.cos(th),
    u = Math.cos(a) * s,
    v = Math.sin(a) * s;
  return [c[3] * k + c[6] * u + c[9] * v, c[4] * k + c[7] * u + c[10] * v, c[5] * k + c[8] * u + c[11] * v];
};
const at3 = (c, d, r) => [c[0] + d[0] * r, c[1] + d[1] * r, c[2] + d[2] * r];

function blur(A, passes, fn) {
  const T = new Float32Array(NC);
  for (let p = 0; p < passes; p++) {
    T.set(A);
    for (let j = 0; j <= NT; j++)
      for (let i = 0; i < NA; i++) {
        const k = j * NA + i,
          m =
            0.25 *
            (T[j * NA + ((i + 1) % NA)] +
              T[j * NA + ((i + NA - 1) % NA)] +
              T[Math.max(0, j - 1) * NA + i] +
              T[Math.min(NT, j + 1) * NA + i]);
        A[k] = fn(T[k], m, k);
      }
    let s = 0;
    for (let i = 0; i < NA; i++) s += A[i] / NA;
    A.fill(s, 0, NA);
  }
}

function look(A, a, t) {
  let x = (a / TAU) * NA;
  x -= Math.floor(x / NA) * NA;
  const i = Math.min(NA - 1, x | 0),
    i1 = (i + 1) % NA,
    y = clamp(t, 0, 1) * (NT - 0.001),
    j = y | 0;
  return mix(mix(A[j * NA + i], A[j * NA + i1], x - i), mix(A[(j + 1) * NA + i], A[(j + 1) * NA + i1], x - i), y - j);
}

export function survey(sdf, room, free, p, n, R, depth = 0.85) {
  const D0 = R * depth,
    c0 = at3(p, n, -D0);
  for (let k = 0; k < 8 && sdf(c0[0], c0[1], c0[2]) > -0.3; k++) c0[1] -= 0.25;
  const ax = [p[0] - c0[0], p[1] - c0[1], p[2] - c0[2]],
    D = Math.hypot(...ax);
  ax[0] /= D;
  ax[1] /= D;
  ax[2] /= D;
  const c = [...c0, ...ax, ...frameOf(ax[0], ax[1], ax[2])],
    th = Math.min(1.4, Math.atan((R * 1.15) / D) * 1.12);
  const G = new Float32Array(NC),
    C = new Float32Array(NC),
    O = new Float32Array(NC),
    Q = new Float32Array(NC);
  let bad = 0,
    tot = 0,
    dev = 0;
  for (let j = 0; j <= NT; j++)
    for (let i = 0; i < NA; i++) {
      const k = j * NA + i;
      if (j === 0 && i) {
        G[k] = G[0];
        continue;
      }
      const t = (j / NT) * th,
        d = dirIn(c, t, (i / NA) * TAU),
        ideal = D / Math.cos(t * 0.85);
      const lo = Math.max(0.2, ideal - 0.5 - R * 0.55),
        hi = ideal + 0.4 + R * 0.45;
      let r = hi + 0.3;
      for (let it = 0; it < 48 && r > lo; it++) {
        const q = sdf(c[0] + d[0] * r, c[1] + d[1] * r, c[2] + d[2] * r);
        if (q < 0.015) break;
        r -= Math.max(q * 0.9, 0.04);
      }
      G[k] = clamp(r, lo, hi);
      if (j < NT * 0.8) {
        tot++;
        dev += Math.abs(G[k] - ideal);
        if (r <= lo || r >= hi) bad++;
      }
    }
  const S = G.slice();
  blur(S, 5, (a, m, k) => Math.max(mix(a, m, 0.7), G[k] - 0.15));
  let sum = 0,
    cnt = 0,
    no = 0;
  for (let j = 0; j <= NT; j += ST)
    for (let i = 0; i < NA; i += ST) {
      const k = j * NA + i;
      if (!j && i) {
        Q[k] = Q[0];
        continue;
      }
      const d = dirIn(c, (j / NT) * th, (i / NA) * TAU),
        w = at3(c, d, S[k]);
      Q[k] = Math.max(0, room(w[0], w[1], w[2], d) - Math.max(0, S[k] - G[k]));
      if (j <= 8) {
        sum += Q[k];
        cnt++;
      }
    }
  for (let j = 0; j <= NT; j++)
    for (let i = 0; i < NA; i++) {
      const k = j * NA + i,
        j0 = Math.min(NT - ST, j - (j % ST)),
        i0 = i - (i % ST),
        i1 = (i0 + ST) % NA,
        fx = (i - i0) / ST;
      C[k] = mix(
        mix(Q[j0 * NA + i0], Q[j0 * NA + i1], fx),
        mix(Q[(j0 + ST) * NA + i0], Q[(j0 + ST) * NA + i1], fx),
        (j - j0) / ST,
      );
      const w = at3(c, dirIn(c, (j / NT) * th, (i / NA) * TAU), G[k]);
      O[k] = Math.min(1, free(w[0], w[1], w[2]));
      if (O[k] < 0 && j < NT * 0.7) no++;
    }
  return { c, th, R, D, G, S, C, O, room: sum / cnt, bad: bad / tot, no: no / (NC * 0.7), dev: dev / tot };
}

export function lower(F, guard) {
  const Q = new Float32Array(NC);
  let sum = 0,
    cnt = 0;
  for (let j = 0; j <= NT; j += ST)
    for (let i = 0; i < NA; i += ST) {
      const k = j * NA + i;
      if (!j && i) {
        Q[k] = Q[0];
        continue;
      }
      const d = dirIn(F.c, (j / NT) * F.th, (i / NA) * TAU),
        w = at3(F.c, d, F.S[k]),
        up = Math.max(0, guard(w[0], w[1], w[2], 0.4));
      Q[k] = Math.min(F.C[k], Math.max(0, (d[1] > 0.3 ? up / d[1] : up > 0 ? 3 : 0) - Math.max(0, F.S[k] - F.G[k])));
      if (j <= 8) {
        sum += Q[k];
        cnt++;
      }
    }
  for (let j = 0; j <= NT; j++)
    for (let i = 0; i < NA; i++) {
      const k = j * NA + i,
        j0 = Math.min(NT - ST, j - (j % ST)),
        i0 = i - (i % ST),
        i1 = (i0 + ST) % NA,
        fx = (i - i0) / ST;
      F.C[k] = Math.min(
        F.C[k],
        mix(
          mix(Q[j0 * NA + i0], Q[j0 * NA + i1], fx),
          mix(Q[(j0 + ST) * NA + i0], Q[(j0 + ST) * NA + i1], fx),
          (j - j0) / ST,
        ),
      );
    }
  return sum / cnt;
}

export function shell(F, rng, o) {
  const ph = rng.range(0, 90),
    T = new Float32Array(NC),
    E = new Float32Array(NC),
    out = new Float32Array(NA),
    c = F.c;
  const ea = rng.range(0, TAU),
    turn = rng.chance(0.5) ? 1 : -1,
    big = F.R > 1.5;
  const nc = big
    ? o.n[0] + Math.floor(rng.next() * (o.n[1] - o.n[0] + 1))
    : (F.R > 1.0 ? 2 : 1) + (rng.chance(0.5) ? 1 : 0);
  const cr = [[Math.cos(ea) * (nc > 1 ? 0.25 : 0.05), Math.sin(ea) * (nc > 1 ? 0.25 : 0.05), nc > 1 ? 0.78 : 0.97, 1]];
  for (let k = 1; k < nc; k++) {
    const a = ea + turn * ([2.9, 1.6, -1.7][k - 1] + rng.sym(0.35)),
      r = [0.62, 0.5, 0.42][k - 1] * rng.range(0.92, 1.06),
      d = 1.02 - r;
    cr.push([Math.cos(a) * d, Math.sin(a) * d, r, [0.62, 0.46, 0.4][k - 1] * rng.range(0.9, 1.15)]);
  }
  const wild = o.wild || 0,
    down = Math.atan2(-c[10], -c[7]);
  if (wild) {
    [
      [2.4, 0.3, 0.72, 1.1],
      [-1.6, 0.45, 0.6, 0.8],
      [0.7, 0.45, 0.55, 0.75],
      [-0.5, 0.5, 0.45, 0.6],
    ]
      .slice(0, nc)
      .forEach(([m, d, r, h], k) => {
        const a = down + m;
        cr[k] = [Math.cos(a) * d, Math.sin(a) * d, r, h];
      });
  }
  const wrap = (d) => Math.atan2(Math.sin(d), Math.cos(d));
  for (let i = 0; i < NA; i++) {
    const a = (i / NA) * TAU,
      ca = Math.cos(a),
      sa = Math.sin(a);
    let lim = nc > 1 ? (wild ? 0.72 : 0.74) : 0.9;
    for (const q of cr) {
      const b = q[0] * ca + q[1] * sa,
        dd = b * b - (q[0] ** 2 + q[1] ** 2) + q[2] ** 2;
      if (dd > 0) lim = Math.max(lim, b + Math.sqrt(dd));
    }
    lim = Math.min(
      0.92,
      0.96 *
        lim *
        (1 -
          (o.elong || 0) * (0.5 - 0.5 * Math.cos(2 * (a - ea))) -
          (o.irr || 0) * sat(0.5 + 0.9 * noise(ca * 1.8 + ph, sa * 1.8, 2)) -
          (o.rag || 0) * sat(0.5 + noise(ca * 5, sa * 5 + ph, 5))),
    );
    if (wild) {
      const d = wrap(a - down),
        bay = (m, w) => Math.exp(-(((d - m) / w) ** 2));
      lim *=
        1 -
        wild *
          (0.4 * bay(1.4, 0.3) +
            0.36 * bay(-0.4, 0.3) +
            0.25 * bay(-2.6, 0.35) +
            0.1 * sat(0.5 + 1.5 * noise(ca * 4 + ph, sa * 4, 3)));
    }
    for (let j = 3; j <= NT; j++)
      if (F.O[j * NA + i] < 0.1) {
        lim = Math.min(lim, Math.max(0.2, (j - 1) / NT));
        break;
      }
    out[i] = lim;
  }
  {
    const t = out.slice();
    for (let i = 0; i < NA; i++)
      out[i] = Math.min(t[i] + 0.03, 0.6 * t[i] + 0.2 * (t[(i + 1) % NA] + t[(i + NA - 1) % NA]));
  }
  let mean = 0;
  for (const v of out) mean += v / NA;
  const Hm = Math.min(o.hmax || 9, o.H * F.R * (big ? 1 : 1.2)),
    prof = (f) => (f >= 1 ? 0 : Math.pow(1 - Math.pow(f, o.pe), o.pq));
  for (let j = 0; j <= NT; j++)
    for (let i = 0; i < NA; i++) {
      const t = j / NT,
        a = (i / NA) * TAU,
        f = t / out[i],
        k = j * NA + i,
        x = (Math.cos(a) * t) / 0.96,
        y = (Math.sin(a) * t) / 0.96;
      let s = o.rim;
      for (const q of cr) {
        const w = q[3] * prof(Math.hypot(x - q[0], y - q[1]) / (q[2] * (wild ? 1.08 : 1.2))),
          hh = sat(0.5 + (0.5 * (w - s)) / 0.15);
        s = mix(s, w, hh) + 0.15 * hh * (1 - hh) * 0.4;
      }
      if (wild) {
        const q = noise(x * 2.2 + ph, y * 2.2, 11),
          soft = sat(0.5 + 1.5 * noise(Math.cos(a) * 1.5, Math.sin(a) * 1.5 + ph, 4));
        s *= clamp(1.05 + wild * 0.3 * q, 0.75, 1.3);
        s *=
          f >= 1 ? 0 : mix(0.5, 0.15, soft) + mix(0.5, 0.85, soft) * Math.pow(1 - Math.pow(f, mix(5, 2.4, soft)), 0.55);
      } else s *= f >= 1 ? 0 : 0.45 + 0.55 * Math.pow(1 - Math.pow(f, 5), 0.5);
      const up = dirIn(c, t * F.th, a)[1];
      s *= mix(1, 0.55 + 0.6 * sat(up), o.up || 0);
      const room = Math.max(0.06, F.C[k] - (o.pad || 0)),
        h = Hm * s;
      T[k] = h < room * 0.6 ? h : room * 0.6 + room * 0.4 * (1 - Math.exp(-(h - room * 0.6) / (room * 0.4)));
    }
  blur(T, 1, (a, m) => mix(a, m, 0.5));
  const B = new Float32Array(NC);
  for (let j = 0; j <= NT; j++)
    for (let i = 0; i < NA; i++) {
      const k = j * NA + i;
      B[k] = Math.min(mix(F.S[k], F.G[k], sstep(0.8, 1.02, j / NT / out[i])), F.G[k] + (o.span ?? 0.4));
    }
  if (o.level) {
    const lv = cr.map((q) => {
      const a = Math.atan2(q[1], q[0]),
        t = Math.hypot(q[0], q[1]) * 0.96;
      return c[1] + dirIn(c, t * F.th, a)[1] * (look(B, a, t) + look(T, a, t));
    });
    const T0 = T.slice();
    for (let j = 0; j <= NT; j++)
      for (let i = 0; i < NA; i++) {
        const k = j * NA + i,
          t = j / NT,
          a = (i / NA) * TAU,
          f = t / out[i];
        if (f >= 1) continue;
        const x = (Math.cos(a) * t) / 0.96,
          y = (Math.sin(a) * t) / 0.96,
          dy = dirIn(c, t * F.th, a)[1];
        if (dy < 0.25) continue;
        let sw = 0,
          L = 0,
          m = 0;
        for (let n = 0; n < nc; n++) {
          const q = cr[n],
            g = Math.hypot(x - q[0], y - q[1]) / q[2],
            w = Math.exp(-((g * 1.6) ** 4)) + 1e-4;
          sw += w;
          L += w * lv[n];
          m = Math.max(m, w);
        }
        const want = (L / sw - c[1]) / dy - B[k],
          room = Math.max(0.06, F.C[k] - (o.pad || 0));
        const to = clamp(want, T0[k] * 0.55, Math.min(Math.max(T0[k], room), T0[k] + 0.3 * Hm + 0.1));
        T[k] = mix(T0[k], to, o.level * sat(m * 1.3) * sstep(0.25, 0.6, dy) * (1 - sstep(0.85, 1, f)));
      }
    blur(T, 1, (a, m) => mix(a, m, 0.5));
  }
  let top = 0.05;
  for (const v of T) top = Math.max(top, v);
  for (let j = 0; j <= NT; j++)
    for (let i = 0; i < NA; i++) {
      const k = j * NA + i,
        f = j / NT / out[i];
      E[k] = mix(Math.max(B[k] + T[k], F.G[k] + Math.min(0.1, T[k])), F.G[k] - 0.2, sstep(0.95, 1.1, f));
    }
  const at = (a) => {
    let x = (a / TAU) * NA;
    x -= Math.floor(x / NA) * NA;
    const i = Math.min(NA - 1, x | 0);
    return mix(out[i], out[(i + 1) % NA], x - i);
  };
  const point = (a, t, P, inset = 0) => {
    const tt = Math.min(1, t * at(a) * 1.1),
      r = look(E, a, tt) - inset * (1 - t);
    const th = tt * F.th,
      sn = Math.sin(th),
      k = Math.cos(th),
      u = Math.cos(a) * sn,
      v = Math.sin(a) * sn;
    P[0] = c[0] + (c[3] * k + c[6] * u + c[9] * v) * r;
    P[1] = c[1] + (c[4] * k + c[7] * u + c[10] * v) * r;
    P[2] = c[2] + (c[5] * k + c[8] * u + c[11] * v) * r;
    P[3] = look(T, a, tt);
    P[4] = look(F.C, a, tt);
    return P;
  };
  const U = new Float64Array(5),
    V = new Float64Array(5),
    W = new Float64Array(5),
    Z = new Float64Array(5);
  const normal = (a, t) => {
    const s = 0.08,
      b = Math.max(t, 0.08),
      da = Math.min(0.6, s / b);
    point(a, b - s, U);
    point(a, b + s, V);
    point(a - da, b, W);
    point(a + da, b, Z);
    const x1 = V[0] - U[0],
      y1 = V[1] - U[1],
      z1 = V[2] - U[2],
      x2 = Z[0] - W[0],
      y2 = Z[1] - W[1],
      z2 = Z[2] - W[2];
    let n = [y2 * z1 - z2 * y1, z2 * x1 - x2 * z1, x2 * y1 - y2 * x1];
    const l = Math.hypot(...n) || 1;
    n = n.map((v) => v / l);
    if (n[0] * (U[0] - c[0]) + n[1] * (U[1] - c[1]) + n[2] * (U[2] - c[2]) < 0) n = n.map((v) => -v);
    return n;
  };
  const c0 = c[0],
    c1 = c[1],
    c2 = c[2],
    c3 = c[3],
    c4 = c[4],
    c5 = c[5],
    c6 = c[6],
    c7 = c[7],
    c8 = c[8],
    c9 = c[9],
    c10 = c[10],
    c11 = c[11],
    th = F.th,
    FG = F.G;
  let lx = NaN,
    ly = NaN,
    lz = NaN,
    lr = 0,
    la = 0,
    lt = 0;
  const chart = (x, y, z) => {
    if (x === lx && y === ly && z === lz) return;
    const dx = x - c0,
      dy = y - c1,
      dz = z - c2,
      r = Math.hypot(dx, dy, dz) || 1;
    la = Math.atan2(dx * c9 + dy * c10 + dz * c11, dx * c6 + dy * c7 + dz * c8);
    lt = Math.acos(clamp((dx * c3 + dy * c4 + dz * c5) / r, -1, 1)) / th;
    lr = r;
    lx = x;
    ly = y;
    lz = z;
  };
  const above = (x, y, z) => {
    chart(x, y, z);
    return lr - look(E, la, lt);
  };
  const across = (x, y, z) => {
    chart(x, y, z);
    return lt / at(la);
  };
  const lift = (x, y, z) => {
    chart(x, y, z);
    return lr - look(FG, la, lt);
  };
  let omin = Infinity,
    omax = -Infinity;
  for (let i = 0; i < NA; i++) {
    omin = Math.min(omin, out[i]);
    omax = Math.max(omax, out[i]);
  }
  const ob = omin > 0 ? 1 : 0;
  const acrossIn = (dx, dy, dz, r0, lo, hi) => {
    const r = r0 || 1,
      t = Math.acos(clamp((dx * c3 + dy * c4 + dz * c5) / r, -1, 1)) / th;
    if (ob) {
      if (t < lo * omin * 0.999999) return 0;
      if (t > hi * omax * 1.000001) return hi + 1;
    }
    return t / at(Math.atan2(dx * c9 + dy * c10 + dz * c11, dx * c6 + dy * c7 + dz * c8));
  };
  const innerThan = (lo) => {
    const lim = ob ? Math.cos(Math.min(3, lo * omin * th)) + 1e-6 : 2;
    return (x, y, z) => {
      const dx = x - c0,
        dy = y - c1,
        dz = z - c2,
        r = Math.sqrt(dx * dx + dy * dy + dz * dz);
      return r > 1e-6 && (dx * c3 + dy * c4 + dz * c5) / r > lim;
    };
  };
  const m = point(0, 0, U);
  return {
    point,
    normal,
    above,
    across,
    lift,
    acrossIn,
    innerThan,
    H: top,
    R: Math.tan(mean * F.th) * F.D,
    c: c.slice(0, 3),
    ax: c.slice(3, 6),
    top: [m[0], m[1], m[2]],
    f: { c, th: F.th, out, E, G: F.G },
  };
}

export function under(f, x, y, z, pad = 0) {
  const c = f.c,
    dx = x - c[0],
    dy = y - c[1],
    dz = z - c[2],
    h = dx * c[3] + dy * c[4] + dz * c[5];
  if (h <= 0.05) return false;
  const r = Math.hypot(dx, dy, dz);
  if (r > 12) return false;
  const a = Math.atan2(dx * c[9] + dy * c[10] + dz * c[11], dx * c[6] + dy * c[7] + dz * c[8]),
    t = Math.acos(clamp(h / r, -1, 1)) / f.th;
  if (t > f.out[Math.round((a / TAU + 1) * NA) % NA] + pad) return false;
  return r > Math.min(look(f.G, a, t), look(f.E, a, t)) - 0.7 && r < look(f.E, a, t) + 1.2;
}
