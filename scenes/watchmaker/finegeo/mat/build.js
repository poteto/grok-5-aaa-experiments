import { Verts, blur, field } from '../core/tiles.js';
import { matForm } from './form.js';
import { clamp, sstep as ss, mix, rng, noise, hash } from '../core/mesh.js';

const { PI, sin, cos, hypot, atan2, sqrt, abs, max, min } = Math,
  TAU = PI * 2;
export const LOOK = {
  n: 512,
  tiles: 8,
  relief: 1.15,
  old: 0.55,
  cav: 0.7,
  rim: 1,
  fuzz: 3500,
  pile: 4000,
  ply: 3,
  tone: 1.0,
  hem: 0.8,
  tilt: 1.3,
  nap: 1.15,
  lit: 0.5,
  cmax: 1.2,
  sun: 0.8,
  roll: 0.35,
  hemIn: 6,
  rollAt: 1.4,
  knee: 0.55,
  fray: 1.0,
  pucker: 0.8,
  reach: 0.95,
  seat: 0.4,
  ftilt: 0.6,
  flit: 0.5,
  fcav: 0.25,
  fshade: 0.1,
  rimRun: 0.25,
  rimTone: 1.05,
};

export function buildMat(D, H, O = LOOK) {
  const { F, L, top, base, T, tool } = D,
    C = F.C,
    cs = F.cs,
    sn = F.sn,
    cx = C.cx,
    cz = C.cz;
  const M = new Verts(1 << 18);
  const wx = (x, z) => cx + x * cs + z * sn,
    wz = (x, z) => cz - x * sn + z * cs;
  const v = (x, y, z, nx, ny, nz, u, w, a, b, k0, k1, k2, k3) =>
    M.v(
      cx + x * cs + z * sn,
      y,
      cz - x * sn + z * cs,
      nx * cs + nz * sn,
      ny,
      nz * cs - nx * sn,
      u / C.w + 0.5,
      w / C.d + 0.5,
      a,
      b,
      k0,
      k1,
      k2,
      k3,
    );
  const held = (x, z) => max(T.hold.get(x, z), tool ? tool.at(x, z) : 0);
  const soft = H ? blur(H, 6) : null;
  const thr = L.thread.map((s) => {
    const a = s.pts[0],
      b = s.pts[s.pts.length - 1];
    return {
      x: (a[0] + b[0]) / 2,
      z: (a[1] + b[1]) / 2,
      hl: hypot(b[0] - a[0], b[1] - a[1]) / 2,
      c: cos(atan2(b[1] - a[1], b[0] - a[0])),
      s: sin(atan2(b[1] - a[1], b[0] - a[0])),
      r: s.r,
    };
  });
  const bins = new Map();
  for (const t of thr)
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        const k = (Math.floor(t.x / 5) + a) * 100 + Math.floor(t.z / 5) + b;
        (bins.get(k) || bins.set(k, []).get(k)).push(t);
      }
  const nearThread = (x, z) => {
    let d = 9;
    const L2 = bins.get(Math.floor(x / 5) * 100 + Math.floor(z / 5));
    if (!L2) return d;
    for (const t of L2) {
      const dx = x - t.x,
        dz = z - t.z;
      if (abs(dx) > 4 || abs(dz) > 4) continue;
      const l = max(abs(dx * t.c + dz * t.s) - t.hl * 0.8, 0),
        q = -dx * t.s + dz * t.c;
      d = min(d, hypot(l, q) - t.r);
    }
    return d;
  };
  const add = (x, z, e, k) => {
    if (!H) return 0;
    let h = H.get(x, z);
    if (e < 7) {
      const d = nearThread(x, z);
      if (d < 0.6) h = mix(min(h, -0.12), h, ss(0.1, 0.6, d));
    }
    return h * O.relief * (1 - 0.85 * k) * ss(O.hemIn, O.hemIn + 4, e);
  };
  const FM = matForm(D, O, held, nearThread);
  const surf = (x, z, e = F.inset(x, z)) => {
    const b = base(x, z),
      k = held(x, z);
    return max(
      0.25,
      b + (top(x, z) - b) * (H ? mix(O.old, 1, max(k, 1 - ss(7, 11, e))) : 1) + add(x, z, e, k) + FM.H.get(x, z),
    );
  };
  const n = O.n,
    G = n + 1,
    A = C.w / 2,
    B = C.d / 2,
    NT = O.tiles,
    TS = n / NT,
    STR = [1, 2, 4],
    S = 4;
  const X = new Float32Array(G * G),
    Z = new Float32Array(G * G),
    Y = new Float32Array(G * G),
    E = new Float32Array(G * G);
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const k = j * G + i,
        u = (i / n) * 2 - 1,
        w = (j / n) * 2 - 1,
        s = max(abs(u), abs(w));
      if (s > 0) {
        const a = atan2(w * B, u * A),
          q = hypot(u * A, w * B) / s,
          R = F.reach(a, 1.3),
          r0 = min(q, R) * 0.8,
          r = s * q,
          t = r <= r0 ? r : r0 + ((r - r0) / (q - r0)) * (R - r0);
        X[k] = cos(a) * t;
        Z[k] = sin(a) * t;
      }
      E[k] = F.inset(X[k], Z[k]);
      Y[k] = surf(X[k], Z[k], E[k]);
    }
  const lock = (a, b, st) => {
    for (let i = 1; i < S; i++) {
      const k = a + i * st,
        t = i / S;
      X[k] = mix(X[a], X[b], t);
      Z[k] = mix(Z[a], Z[b], t);
      Y[k] = mix(Y[a], Y[b], t);
    }
  };
  for (let q = 0; q <= n; q += TS)
    for (let i = 0; i < n; i += S) {
      lock(q * G + i, q * G + i + S, 1);
      lock(i * G + q, (i + S) * G + q, G);
    }
  let RX = null,
    RZ = null,
    RC = null;
  if (H) {
    const m0 = blur(H, 2).g,
      w0 = soft.g,
      w = H.w >> 1,
      h = H.h >> 1,
      tx = H.tx * 2,
      mid = new Float32Array(w * h),
      wide = new Float32Array(w * h);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const k = 2 * j * H.w + 2 * i,
          o = j * w + i;
        mid[o] = (m0[k] + m0[k + 1] + m0[k + H.w] + m0[k + H.w + 1]) / 4;
        wide[o] = (w0[k] + w0[k + 1] + w0[k + H.w] + w0[k + H.w + 1]) / 4;
      }
    const sx = new Float32Array(w * h),
      sz = new Float32Array(w * h),
      sc = new Float32Array(w * h);
    const sun = D.sun || [-0.66, 0.38, -0.65];
    let kx = sun[0] * cs - sun[2] * sn,
      kz = sun[0] * sn + sun[2] * cs;
    const kl = hypot(kx, kz) || 1;
    kx /= kl;
    kz /= kl;
    for (let j = 1; j < h - 1; j++)
      for (let i = 1; i < w - 1; i++) {
        const k = j * w + i,
          x = H.x0 + (i + 0.5) * tx,
          z = H.z0 + (j + 0.5) * tx;
        const e = F.inset(x, z);
        if (e < 5) continue;
        const zone = ss(0.4, 0.65, noise(x / 26 + 5, z / 26 + 1)),
          amp = mix(O.hem, mix(O.nap * 0.45, O.nap, zone), ss(8, 14, e)) * ss(5, 8, e);
        const dx = clamp((mid[k - 1] - mid[k + 1]) / (2 * tx), -0.8, 0.8) * amp,
          dz = clamp((mid[k - w] - mid[k + w]) / (2 * tx), -0.8, 0.8) * amp;
        sx[k] = dx * O.tilt;
        sz[k] = dz * O.tilt;
        sc[k] = (mid[k] - wide[k]) * O.cav * amp + (dx * kx + dz * kz) * O.lit;
      }
    RX = field(sx, w, h, H.x0, H.z0, tx);
    RZ = field(sz, w, h, H.x0, H.z0, tx);
    RC = field(sc, w, h, H.x0, H.z0, tx);
  }
  const id = new Int32Array(G * G).fill(-1);
  const vert = (k) => {
    if (id[k] >= 0) return id[k];
    const i = k % G,
      j = (k / G) | 0,
      l = k - (i ? 1 : 0),
      r = k + (i < n ? 1 : 0),
      d = k - (j ? G : 0),
      u = k + (j < n ? G : 0),
      x = X[k],
      z = Z[k];
    const ax = X[r] - X[l],
      ay = Y[r] - Y[l],
      az = Z[r] - Z[l],
      bx = X[u] - X[d],
      by = Y[u] - Y[d],
      bz = Z[u] - Z[d];
    let gx = (base(x - 1.5, z) - base(x + 1.5, z)) / 3,
      gz = (base(x, z - 1.5) - base(x, z + 1.5)) / 3,
      cav = 1,
      sh = 1;
    if (H) {
      const f = (1 - held(x, z)) * ss(1.3, 2.6, E[k]);
      gx += RX.get(x, z) * f;
      gz += RZ.get(x, z) * f;
      const w = RC.get(x, z) * f;
      cav = clamp(1 + w * 0.6, 0.6, O.cmax);
      sh = clamp(1 + w * O.sun, 0.6, 1.4);
    }
    gx += FM.X.get(x, z);
    gz += FM.Z.get(x, z);
    {
      const w = FM.C.get(x, z);
      cav = clamp(cav * (1 + w * 0.5), 0.5, 1.3);
      sh = clamp(sh * (1 + w), 0.45, 1.6);
    }
    return (id[k] = v(
      x,
      Y[k],
      z,
      by * az - bz * ay,
      bz * ax - bx * az,
      bx * ay - by * ax,
      x,
      z,
      gx * cs + gz * sn,
      gz * cs - gx * sn,
      sh,
      cav,
      0,
      0,
    ));
  };
  const tileAt = (x, z) => {
    const a = atan2(z, x),
      R = F.reach(a, 1.3),
      ca = cos(a),
      sa = sin(a),
      s0 = max(abs(ca) / A, abs(sa) / B),
      q = 1 / s0,
      r0 = min(q, R) * 0.8,
      t = hypot(x, z);
    const r = t <= r0 ? t : r0 + ((t - r0) / (R - r0)) * (q - r0),
      s = clamp(r / q);
    const u = (ca * q * s) / A,
      w = (sa * q * s) / B;
    return min(NT - 1, (((w + 1) / 2) * NT) | 0) * NT + min(NT - 1, (((u + 1) / 2) * NT) | 0);
  };
  const tiles = Array.from({ length: NT * NT }, (_, i) => ({
    i,
    ti: i % NT,
    tj: (i / NT) | 0,
    lv: [],
    err: [0, 0],
    items: [],
    fuzz: [],
  }));
  for (const s of L.thread) tiles[tileAt(s.x, s.z)].items.push({ s });
  for (const p of L.pills) tiles[tileAt(p.x, p.z)].items.push({ p });
  const wear = (a) => (L.X && L.X.rimWear ? L.X.rimWear(a) : 0);
  const rimCol = new Map();
  const ROWS = 6;
  const EDGE = [
    [1.3, 0],
    [0.8, 0.06],
    [0.4, 0.18],
    [0.1, 0.38],
    [-0.12, 0.62],
    [-0.25, 0.84],
    [-0.3, 1],
  ];
  const profAt = (f) => {
    const x = clamp(f) * ROWS,
      i = min(ROWS - 1, x | 0),
      t = x - i;
    return [mix(EDGE[i][0], EDGE[i + 1][0], t), mix(EDGE[i][1], EDGE[i + 1][1], t)];
  };
  const rimNoise = (a, f) => {
    const s = a * 80;
    return (
      (noise(s * 1.3, f * 2.2) - 0.5) * 0.22 +
      (noise(s * 4.1 + 7, f * 5) - 0.5) * 0.12 +
      (noise(s * 0.21, 3.3) - 0.5) * 0.25
    );
  };
  const column = (k) => {
    let c = rimCol.get(k);
    if (c) return c;
    const a = atan2(Z[k], X[k]),
      q = vert(k),
      w = wear(a),
      ca = cos(a),
      sa = sin(a),
      h0 = Y[k];
    c = [q];
    for (let r = 1; r <= ROWS; r++) {
      const f = r / ROWS;
      let [e, d] = profAt(f);
      const nz = rimNoise(a, f) * O.rim * 0.5 * (0.6 + w) * (1 - d * 0.5);
      e = min(1.2, e + nz);
      const [x, z] = F.along(a, e);
      const out = 0.15 + 1.5 * d,
        up = 1.55 - 1.5 * d;
      const run = ((1.3 - e) * 0.8 + d * h0 * 0.7) * O.rimRun,
        ux = X[k] - ca * run * 0.9,
        uz = Z[k] - sa * run * 0.9;
      const tone = O.rimTone + 0.25 * w + (noise(a * 300, f * 3) - 0.5) * 0.15;
      c.push(
        v(x, h0 * (1 - d), z, ca * out, up, sa * out, ux, uz, M.V[q * 2], M.V[q * 2 + 1], tone, 1 - 0.55 * d, d, 0),
      );
    }
    rimCol.set(k, c);
    return c;
  };
  const path = (s) => {
    const y = top(s.x, s.z);
    return s.pts.map((p) => [p[0], max(y, top(p[0], p[1]) - 0.05) + FM.H.get(p[0], p[1]) + p[2], p[1]]);
  };
  const resample = (P, k) => {
    const out = [];
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[max(0, i - 1)],
        b = P[i],
        c = P[i + 1],
        d = P[min(P.length - 1, i + 2)];
      for (let j = 0; j < k; j++) {
        const t = j / k,
          t2 = t * t,
          t3 = t2 * t;
        out.push(
          [0, 1, 2].map(
            (q) =>
              0.5 *
              (2 * b[q] +
                (c[q] - a[q]) * t +
                (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 +
                (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3),
          ),
        );
      }
    }
    out.push(P[P.length - 1]);
    return out;
  };
  const stitch = (s, l) => {
    const P0 = path(s),
      len0 = hypot(P0[6][0] - P0[0][0], P0[6][2] - P0[0][2]) || 1;
    const P = resample(P0, [max(2, Math.round(len0 * 1.1)), 2, 1][l]);
    const tx = (P0[6][0] - P0[0][0]) / len0,
      tz = (P0[6][2] - P0[0][2]) / len0,
      sx = -tz,
      sz = tx;
    const acc = [0];
    for (let i = 1; i < P.length; i++) acc.push(acc[i - 1] + hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]));
    const rad = (u) => s.r * 1.02 * (0.62 + 0.38 * sin(PI * u));
    const ph0 = hash(s.x, s.z) * TAU;
    if (l === 2) {
      let prev = null;
      P.forEach((p, i) => {
        const u = i / (P.length - 1),
          r = rad(u),
          cur = [];
        for (let k = 0; k < 5; k++) {
          const th = (k / 4) * PI,
            c = cos(th),
            h = sin(th);
          cur.push(
            v(
              p[0] + sx * c * r,
              p[1] + h * r,
              p[2] + sz * c * r,
              sx * c,
              h + 0.25,
              sz * c,
              s.x,
              s.z,
              acc[i],
              th,
              s.tone,
              0.6 + 0.4 * h,
              u,
              1,
            ),
          );
        }
        if (prev) for (let k = 1; k < 5; k++) M.q(prev[k - 1], cur[k - 1], cur[k], prev[k]);
        prev = cur;
      });
      return;
    }
    const plies = O.ply,
      sides = l ? 4 : 6,
      twist = 3.6;
    for (let pl = 0; pl < plies; pl++) {
      let prev = null;
      for (let i = 0; i < P.length; i++) {
        const u = i / (P.length - 1),
          r = rad(u),
          p = P[i],
          a = P[max(0, i - 1)],
          b = P[min(P.length - 1, i + 1)];
        let dx = b[0] - a[0],
          dy = b[1] - a[1],
          dz = b[2] - a[2];
        const dl = hypot(dx, dy, dz) || 1;
        dx /= dl;
        dy /= dl;
        dz /= dl;
        let ux = -sz * dy,
          uy = sz * dx - sx * dz,
          uz = sx * dy;
        const ul = hypot(ux, uy, uz) || 1;
        ux /= ul;
        uy /= ul;
        uz /= ul;
        if (uy < 0) {
          ux = -ux;
          uy = -uy;
          uz = -uz;
        }
        const th = ph0 - twist * acc[i] + (pl * TAU) / plies;
        const off = r * 0.5,
          pr = r * 0.6,
          c = cos(th),
          h = sin(th);
        const ox = sx * c + ux * h,
          oy = uy * h,
          oz = sz * c + uz * h;
        const qx = p[0] + ox * off,
          qy = p[1] + r * 0.25 + oy * off * 0.8,
          qz = p[2] + oz * off;
        const cur = [];
        for (let k = 0; k <= sides; k++) {
          const g = (k / sides) * TAU,
            gc = cos(g),
            gs = sin(g);
          const nx = sx * gc + ux * gs,
            ny = uy * gs,
            nz = sz * gc + uz * gs;
          const outer = nx * ox + ny * oy + nz * oz;
          const ao =
            clamp(0.55 + 0.45 * ss(-0.6, 0.7, outer) * (0.7 + 0.3 * ss(-0.5, 0.8, ny)), 0.45, 1) *
            (0.75 + 0.25 * ss(0, 0.25, min(u, 1 - u)));
          cur.push(
            v(
              qx + nx * pr,
              qy + ny * pr * 0.9,
              qz + nz * pr,
              nx * 0.8 + ox * 0.4,
              ny * 0.8 + oy * 0.4 + 0.25,
              nz * 0.8 + oz * 0.4,
              s.x,
              s.z,
              acc[i],
              (PI / 2 - 9 * acc[i]) / 2 - (1 - ss(-0.2, 0.8, outer)) * 1.3,
              s.tone * O.tone * (0.94 + 0.06 * pl),
              ao,
              u,
              1,
            ),
          );
        }
        if (prev) for (let k = 1; k <= sides; k++) M.q(prev[k - 1], cur[k - 1], cur[k], prev[k]);
        prev = cur;
      }
    }
  };
  const pill = (p, l) => {
    const y = surf(p.x, p.z),
      ns = [14, 8, 6][l],
      nr = [6, 3, 2][l],
      ca = cos(p.a),
      sa = sin(p.a),
      rows = [];
    for (let j = 0; j <= nr; j++) {
      const ph = (j / nr) * 1.5,
        row = [];
      for (let i = 0; i < (j ? ns : 1); i++) {
        const th = (i / ns) * TAU,
          w =
            1 +
            0.25 * sin(2 * th + p.seed) +
            0.2 * sin(3 * th + p.seed * 3) +
            0.1 * sin(5 * th + j + p.seed) +
            (l ? 0 : 0.08 * sin(9 * th + j * 2));
        const rr = sin(ph) * p.r * w,
          ex = cos(th) * rr * p.e,
          ez = sin(th) * rr,
          dx = ex * ca - ez * sa,
          dz = ex * sa + ez * ca;
        row.push(
          v(
            p.x + dx,
            y - 0.08 + (j < nr ? cos(ph) ** 1.5 : 0) * (p.h + 0.08) * (1 + 0.5 * (w - 1)),
            p.z + dz,
            dx,
            p.r * 2.5,
            dz,
            p.x,
            p.z,
            th,
            ph,
            1,
            0.85 + 0.15 * clamp(cos(ph) + 0.4),
            0,
            2,
          ),
        );
      }
      rows.push(row);
    }
    for (let i = 0; i < ns; i++) {
      const k = (i + 1) % ns;
      M.t(rows[0][0], rows[1][i], rows[1][k]);
      for (let j = 1; j < nr; j++) M.q(rows[j][i], rows[j + 1][i], rows[j + 1][k], rows[j][k]);
    }
  };
  const R = rng(77);
  const g3 = () => (R() + R() + R() - 1.5) * 1.15;
  const fibre = (P, r, tone, kind, ox, oz, free) => {
    let prev = null,
      len = 0;
    for (let i = 0; i < P.length; i++) {
      const p = P[i],
        a = P[max(0, i - 1)],
        b = P[min(P.length - 1, i + 1)],
        l = hypot(b[0] - a[0], b[2] - a[2]) || 1,
        tx = (b[0] - a[0]) / l,
        tz = (b[2] - a[2]) / l,
        u = i / (P.length - 1);
      if (i) len += hypot(p[0] - P[i - 1][0], p[2] - P[i - 1][2]);
      const rr = r * (free ? 1 - 0.75 * u : 0.45 + 0.55 * sin(PI * u));
      const cur = [
        v(p[0] - tz * rr, p[1], p[2] + tx * rr, -tz * 0.7, 0.8, tx * 0.7, ox, oz, len, 0, tone, 0.8, 0, kind),
        v(p[0], p[1] + rr, p[2], 0, 1.8, 0, ox, oz, len, PI / 2, tone, 1, 0, kind),
        v(p[0] + tz * rr, p[1], p[2] - tx * rr, tz * 0.7, 0.8, -tx * 0.7, ox, oz, len, PI, tone, 0.8, 0, kind),
      ];
      if (prev) {
        M.q(prev[0], cur[0], cur[1], prev[1]);
        M.q(prev[1], cur[1], cur[2], prev[2]);
      }
      prev = cur;
    }
  };
  const fuzz = [];
  for (const s of L.thread) {
    const P0 = path(s);
    if (s.pts[3][2] < 0) continue;
    for (let i = 0; i < 3; i++) {
      const k = 1 + ((R() * 5) | 0),
        p = P0[k],
        a = R() * TAU,
        len = 0.25 + R() * 0.45,
        P = [];
      let d = a,
        x = p[0] + cos(a) * s.r * 0.6,
        z = p[2] + sin(a) * s.r * 0.6,
        y = p[1] + s.r * 0.8;
      const cu = g3() * 0.25;
      for (let j = 0; j <= 5; j++) {
        P.push([x, y, z]);
        d += cu;
        x += (cos(d) * len) / 5;
        z += (sin(d) * len) / 5;
        y += (0.5 - j * 0.25) * len * 0.12;
      }
      fuzz.push({
        key: 0.4 + R() * 0.6,
        t: tileAt(s.x, s.z),
        P,
        r: 0.014,
        tone: s.tone * 0.8,
        kind: 1,
        x: s.x,
        z: s.z,
        free: true,
      });
    }
  }
  for (let i = 0; i < O.fuzz; i++) {
    const a = -PI + R() * TAU,
      w = wear(a),
      grp = noise(a * 40, 1.7);
    if (R() > 0.35 + 0.65 * max(w, ss(0.45, 0.75, grp))) {
      i -= 0.5;
      continue;
    }
    const f = 0.1 + R() * 0.85,
      [e, d] = profAt(f),
      [x0, z0] = F.along(a, e + 0.1),
      [xi, zi] = F.along(a, 1.4);
    if (held(xi, zi) > 0.3) continue;
    const h0 = surf(xi, zi, 1.4),
      y0 = h0 * (1 - d);
    const len = (0.35 + 1.1 * R() ** 2.5) * (0.8 + 0.8 * w),
      lean = g3() * 1.1 + (noise(a * 9, 5) - 0.5) * 1.4,
      curl = g3() * 0.22,
      lift = (R() - 0.4) * 0.5,
      ph = R() * 6,
      K = 5;
    let px = x0,
      pz = z0,
      py = y0,
      dir = a + lean;
    const P = [];
    for (let k = 0; k <= K; k++) {
      const u = k / K,
        wob = 0.035 * sin(u * 7 + ph);
      P.push([px - sin(dir) * wob, max(0.04, py), pz + cos(dir) * wob]);
      dir += curl;
      px += (cos(dir) * len) / K;
      pz += (sin(dir) * len) / K;
      py += ((lift - u * 0.5) * len) / K;
    }
    fuzz.push({
      key: R(),
      t: tileAt(xi, zi),
      P,
      r: 0.018 + R() * 0.016,
      tone: 1.5 + R() * 0.6,
      kind: 3,
      x: xi,
      z: zi,
      free: true,
    });
  }
  const KEEP = (0.035 / 1.12 / 0.11) ** 2;
  const onTop = (x, z) => {
    const e = F.inset(x, z);
    if (e >= 1.3) return surf(x, z, e);
    const a = atan2(z, x),
      [xi, zi] = F.along(a, 1.3);
    return surf(xi, zi, 1.3) * (0.45 + 0.55 * ss(-0.45, 1.3, e));
  };
  const keep = (o, key) => {
    const y0 = o.clump ? onTop(o.x, o.z) : 0,
      n1 = o.pts.length - 1;
    const P = resample(
      o.pts.map((p, i) => {
        const g = onTop(p[0], p[1]);
        return [p[0], max(0.05, (o.clump ? max(g, y0 * (1 - 0.6 * (i / n1))) : g) + p[2]), p[1]];
      }),
      2,
    );
    fuzz.push({
      kept: true,
      key: key * KEEP,
      t: tileAt(o.x, o.z),
      P,
      r: o.r * O.fray,
      tone: o.tone,
      kind: o.clump ? 4 : 3,
      x: o.x,
      z: o.z,
      free: !!o.free,
    });
  };
  L.fray.forEach((o, i, l) => keep(o, (i + 0.5) / l.length));
  (L.clumps || []).forEach((o, i, l) => keep(o, ((i + 0.5) / l.length) ** 2));
  for (let i = 0, made = 0; i < O.pile && made < O.pile; i++) {
    const x = (R() - 0.5) * C.w,
      z = (R() - 0.5) * C.d,
      e = F.inset(x, z);
    if (e < 2.5 || held(x, z) > 0.1) continue;
    const grp = noise(x / 16 + 3, z / 16),
      lie = H ? H.get(x, z) - soft.get(x, z) : 0;
    if (R() > 0.15 + 0.85 * ss(0.38, 0.68, grp) + lie * 4) continue;
    const a0 = noise(x / 25, z / 25 + 9) * 9 + g3() * 0.35,
      len0 = 1.2 + R() * 2.2,
      up0 = 0.07 + R() * 0.16,
      bend = g3() * 0.35,
      key = R(),
      n0 = 3 + ((R() * 4) | 0),
      tile = tileAt(x, z);
    const y0 = surf(x, z, e),
      ca = cos(a0),
      sa = sin(a0);
    for (let m = 0; m < n0; m++) {
      made++;
      const off = g3() * 0.35,
        sh = g3() * 0.5,
        len = len0 * (0.7 + 0.5 * R()),
        up = up0 * (0.6 + 0.7 * R()),
        a1 = a0 + g3() * 0.12,
        free = R() < 0.6,
        P = [],
        ph = R() * 6;
      const cx = x + ca * sh - sa * off,
        cz = z + sa * sh + ca * off,
        c1 = cos(a1),
        s1 = sin(a1);
      const ya = surf(cx - (c1 * len) / 2, cz - (s1 * len) / 2),
        yb = surf(cx + (c1 * len) / 2, cz + (s1 * len) / 2);
      for (let k = 0; k <= 4; k++) {
        const u = k / 4,
          t = (u - 0.5) * len,
          o = bend * (4 * (u - 0.5) ** 2 - 0.5) * len * 0.4 + 0.03 * sin(u * 9 + ph);
        const g = mix(mix(ya, yb, u), y0, 0.3 * sin(PI * u));
        P.push([cx + c1 * t - s1 * o, g + (free ? u ** 1.3 : sin(PI * u)) * up - 0.03, cz + s1 * t + c1 * o]);
      }
      fuzz.push({
        key: min(0.999, 0.25 + key * 0.7 + m * 0.01),
        t: tile,
        P,
        r: 0.014 + R() * 0.012,
        tone: 1.0 + R() * 0.3,
        kind: 4,
        x,
        z,
        free,
      });
    }
  }
  for (const f of fuzz) if (!f.kept) f.key = KEEP + (1 - KEEP) * f.key;
  fuzz.sort((a, b) => a.key - b.key);
  for (const f of fuzz) tiles[f.t].fuzz.push(f);
  const loopIdx = (t) => {
    const out = [],
      i0 = t.ti * TS,
      j0 = t.tj * TS;
    if (t.tj === 0) out.push([j0 * G + i0, 1]);
    if (t.ti === NT - 1) out.push([j0 * G + n, G]);
    if (t.tj === NT - 1) out.push([n * G + i0, 1]);
    if (t.ti === 0) out.push([j0 * G, G]);
    return out;
  };
  for (const t of tiles) {
    const i0 = t.ti * TS,
      j0 = t.tj * TS;
    let x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9;
    for (let j = 0; j <= TS; j += 8)
      for (let i = 0; i <= TS; i += 8) {
        const k = (j0 + j) * G + i0 + i,
          X1 = wx(X[k], Z[k]),
          Z1 = wz(X[k], Z[k]);
        x0 = min(x0, X1);
        x1 = max(x1, X1);
        z0 = min(z0, Z1);
        z1 = max(z1, Z1);
      }
    t.c = [(x0 + x1) / 2, 1, (z0 + z1) / 2];
    t.r = hypot(x1 - x0, z1 - z0) / 2 + 4;
    for (let l = 0; l < 2; l++) {
      const s = STR[l + 1];
      let e = 0,
        sum = 0,
        cnt = 0;
      for (let j = 0; j < TS; j += 1)
        for (let i = j & 1; i < TS; i += 2) {
          const bi = i - (i % s),
            bj = j - (j % s),
            k = (j0 + bj) * G + i0 + bi,
            fu = (i - bi) / s,
            fv = (j - bj) / s;
          const y = mix(mix(Y[k], Y[k + s], fu), mix(Y[k + s * G], Y[k + s * G + s], fu), fv),
            d = abs(y - Y[(j0 + j) * G + i0 + i]);
          sum += d * d;
          cnt++;
          if (d > e) e = d;
        }
      t.err[l] = max(sqrt(sum / cnt) * 1.6, t.items.length ? [0.035, 0.09][l] : 0.01);
      if (l) t.err[l] = max(t.err[l], t.err[0] * 1.5);
    }
    const under =
      T.under.get(X[(j0 + TS / 2) * G + i0 + TS / 2], Z[(j0 + TS / 2) * G + i0 + TS / 2]) > 0.95 &&
      [
        [0, 0],
        [TS, 0],
        [0, TS],
        [TS, TS],
      ].every(([a, b]) => T.under.get(X[(j0 + b) * G + i0 + a], Z[(j0 + b) * G + i0 + a]) > 0.9);
    const fm = M.m,
      ends = [];
    for (const f of t.fuzz) {
      fibre(f.P, f.r, f.tone, f.kind, f.x, f.z, f.free);
      ends.push(M.m - fm);
    }
    const nf = M.m - fm;
    t.ends = ends;
    t.keys = t.fuzz.map((f) => f.key);
    t.fib = fm;
    for (let l = 0; l < 3; l++) {
      if (under && l) {
        t.lv.push(t.lv[0]);
        continue;
      }
      const s = under ? 4 : STR[l],
        m0 = M.m;
      for (let j = 0; j < TS; j += s)
        for (let i = 0; i < TS; i += s) {
          const k = (j0 + j) * G + i0 + i;
          M.q(vert(k), vert(k + s), vert(k + s + s * G), vert(k + s * G));
        }
      for (const [k0, st] of loopIdx(t)) {
        const rs = l === 2 ? 2 : 1,
          cs2 = max(s, l === 2 ? 4 : s);
        for (let i = 0; i < TS; i += cs2) {
          const a = column(k0 + i * st),
            b = column(k0 + (i + cs2) * st);
          for (let r = 0; r < ROWS; r += rs) M.q(a[r], b[r], b[r + rs], a[r + rs]);
        }
      }
      for (const it of t.items)
        if (it.s) stitch(it.s, l);
        else pill(it.p, l);
      const cnt = M.m - m0;
      t.lv.push([m0, cnt, nf]);
    }
    t.items = t.fuzz = null;
  }
  return { mesh: M.data(), tiles, keep: KEEP };
}
