//
//
import { clamp, sat, ss, mix } from './ledge/kit.js';
import { pack } from './chasm-land-map.js';
import { WALLS, frameOf, CRAG, TALUS } from './flint-gorge-frame.js';
import { floorMesh, cutAt } from './flint-gorge-cut.js';

export const STEP = 0.25;

//
export function readCrags(buf, o, hd, sheet) {
  if (!hd.crag) return null;
  const out = [];
  for (const c of hd.crag) {
    const take = (T, n) => {
      const a = new T(buf.slice(o, o + n * T.BYTES_PER_ELEMENT));
      o += n * T.BYTES_PER_ELEMENT;
      if (sheet) o = (o + 3) & ~3;
      return a;
    };
    const ref = Float32Array.from(take(Int16Array, c.n * c.ny), (v) => v / 100);
    const span = Float32Array.from(take(Int16Array, c.n * 2), (v) => v / 100);
    const brk = c.brk ? take(Uint8Array, c.n * c.ny) : new Uint8Array(c.n * c.ny);
    const fans = take(Float32Array, c.nf * c.fs * c.fs * 2);
    const stones = take(Float32Array, c.ns * 8);
    out.push({ ...c, ref, span, brk, fans, stones });
  }
  if (sheet && hd.floor) {
    const f = hd.floor,
      n = f.nx * f.nz,
      take = (T, m) => {
        const a = new T(buf.slice(o, o + m * T.BYTES_PER_ELEMENT));
        o = (o + m * T.BYTES_PER_ELEMENT + 3) & ~3;
        return a;
      };
    sheet.floor = {
      ...f,
      y: Float32Array.from(take(Int16Array, n), (v) => v / 100),
      was: Float32Array.from(take(Int16Array, n), (v) => v / 100),
      m: take(Uint8Array, 2 * n),
      stones: take(Float32Array, f.ns * 8),
    };
  }
  return out;
}

class Out {
  constructor(cap = 1 << 16) {
    this.alloc(cap);
    this.n = 0;
    this.I = [];
    this.I2 = [];
  }
  alloc(cap) {
    const b = new ArrayBuffer(cap * 32);
    if (this.buf) new Uint8Array(b).set(new Uint8Array(this.buf));
    this.buf = b;
    this.cap = cap;
    this.F = new Float32Array(b);
    this.S = new Int8Array(b);
    this.U = new Uint8Array(b);
  }
  v(x, y, z, nx, ny, nz, w, bx, by, bz, ch, ao, sky, t0, amp, f0, t1, f1, t2, u, vv) {
    if (this.n >= this.cap) this.alloc(this.cap * 2);
    const i = this.n++,
      o = i * 32,
      S = this.S,
      U = this.U,
      F = this.F;
    F[i * 8] = x;
    F[i * 8 + 1] = y;
    F[i * 8 + 2] = z;
    S[o + 12] = nx * 127;
    S[o + 13] = ny * 127;
    S[o + 14] = nz * 127;
    S[o + 15] = w * 127;
    S[o + 16] = bx * 127;
    S[o + 17] = by * 127;
    S[o + 18] = bz * 127;
    S[o + 19] = (ch + 1) * 10;
    U[o + 20] = ao;
    U[o + 21] = sky;
    U[o + 22] = t0;
    U[o + 23] = amp;
    U[o + 24] = f0;
    U[o + 25] = t1;
    U[o + 26] = f1;
    U[o + 27] = t2;
    if (u !== undefined) pack(U, o + 28, u, vv);
    return i;
  }
}
const b8 = (x) => (x <= 0 ? 0 : x >= 1 ? 255 : (x * 255 + 0.5) | 0);

const refAt = (c, s, y) => {
  const { n, ny, ref } = c,
    x = clamp(s, 0, n - 1.001),
    yy = clamp(y, 0, ny - 1.001),
    i = x | 0,
    j = yy | 0,
    u = x - i,
    v = yy - j,
    k = j * n + i;
  return (ref[k] * (1 - u) + ref[k + 1] * u) * (1 - v) + (ref[k + n] * (1 - u) + ref[k + n + 1] * u) * v;
};

//
export function cragSlopes(R, A, LUT, SMAX) {
  if (!R.crag) return;
  const { W, px, h } = R,
    sc = 2048 / SMAX;
  for (const c of R.crag) {
    const i0 = Math.round(c.u0 / px),
      j0 = Math.round(c.v0 / px),
      w = (c.n - 1) * 8,
      hh = (c.ny - 1) * 8,
      D = new Float32Array(w * hh);
    for (let j = 0; j < hh; j++)
      for (let i = 0; i < w; i++) D[j * w + i] = refAt(c, i * px, j * px) + c.gain * h[(j0 + j) * W + i0 + i];
    const inv = (0.25 / px) * sc;
    for (let j = 1; j < hh - 1; j++)
      for (let i = 1; i < w - 1; i++) {
        const k = j * w + i,
          ul = D[k + w - 1],
          ur = D[k + w + 1],
          dl = D[k - w - 1],
          dr = D[k - w + 1];
        let su = ((D[k + 1] - D[k - 1] + 0.5 * (ur - ul + dr - dl)) * inv + 2048) | 0,
          sv = ((D[k + w] - D[k - w] + 0.5 * (ul - dl + ur - dr)) * inv + 2048) | 0;
        su = su < 0 ? 0 : su > 4096 ? 4096 : su;
        sv = sv < 0 ? 0 : sv > 4096 ? 4096 : sv;
        const o = (j0 + j) * W + i0 + i;
        A[o] = (A[o] & 0xffff0000) | LUT[su] | (LUT[sv] << 8);
      }
  }
}

export function buildCrags(R, site, F, Lt) {
  const C = R.crag;
  if (!C) return null;
  const O = new Out(1 << 17),
    covers = [];
  for (const c of C) {
    const Wl = WALLS.find((w) => w.name === c.name);
    if (!Wl) continue;
    const Fr = frameOf(Wl, STEP),
      { n, span, gain } = c;
    const sp = (s, q) => {
      const x = clamp(s, 0, n - 1.001),
        i = x | 0;
      return mix(span[i * 2 + q], span[i * 2 + 2 + q], x - i);
    };
    const nx = Math.min(Fr.n, Math.round((n - 1) / STEP) + 1),
      rows = Math.round(Wl.h / STEP) + 1;
    const D = new Float32Array(nx * rows),
      P = new Float32Array(nx * rows * 3),
      id = new Int32Array(nx * rows).fill(-1);
    const j0 = new Int32Array(nx),
      j1 = new Int32Array(nx);
    for (let i = 0; i < nx; i++) {
      const s = i * STEP;
      j0[i] = clamp(Math.floor(sp(s, 0) / STEP), 1, rows - 2);
      j1[i] = clamp(Math.ceil(sp(s, 1) / STEP), 1, rows - 2);
    }
    for (let i = 0; i < nx; i++) {
      const s = i * STEP;
      for (let j = j0[i] - 1; j <= j1[i] + 1; j++) {
        const y = j * STEP,
          k = j * nx + i,
          d = (D[k] = Math.max(
            0.3,
            refAt(c, s, y) + gain * R.at(Wl.u0 + clamp(s, 0.15, n - 1.15), Wl.v0 + clamp(y, 0.15, Wl.h - 0.15), 1),
          ));
        P[k * 3] = Fr.X[i] + Fr.NX[i] * d;
        P[k * 3 + 1] = Wl.y0 + y;
        P[k * 3 + 2] = Fr.Z[i] + Fr.NZ[i] * d;
      }
    }
    for (let i = 0; i < nx; i++) {
      const s = i * STEP,
        tx = Fr.NZ[i],
        tz = -Fr.NX[i],
        bx = Fr.NX[i],
        bz = Fr.NZ[i];
      for (let j = j0[i]; j <= j1[i]; j++) {
        const k = j * nx + i,
          y = j * STEP,
          x = P[k * 3],
          wy = P[k * 3 + 1],
          z = P[k * 3 + 2];
        const kl = i > 0 && D[k - 1] ? k - 1 : k,
          kr = i < nx - 1 && D[k + 1] ? k + 1 : k,
          kd = k - nx,
          ku = k + nx;
        const ux = P[kr * 3] - P[kl * 3],
          uz = P[kr * 3 + 2] - P[kl * 3 + 2],
          vx = P[ku * 3] - P[kd * 3],
          vy = 2 * STEP,
          vz = P[ku * 3 + 2] - P[kd * 3 + 2];
        let gx = -uz * vy,
          gy = uz * vx - ux * vz,
          gz = ux * vy;
        const gl = Math.hypot(gx, gy, gz) || 1;
        gx /= gl;
        gy /= gl;
        gz /= gl;
        const wet = sat(F.wet[site.k(x, z)]);
        id[k] = O.v(
          x,
          wy,
          z,
          gx,
          gy,
          gz,
          wet,
          bx,
          0,
          bz,
          CRAG,
          255 * (0.7 + 0.3 * Lt.ao(x, wy, z, bx, bz)),
          255 * sat(Lt.sky(x + bx * 4, z + bz * 4) * 1.3),
          128 + 127 * tx,
          c.brk[clamp(Math.round(y), 0, c.ny - 1) * n + clamp(Math.round(s), 0, n - 1)],
          0,
          128,
          0,
          128 + 127 * tz,
          Wl.u0 + s,
          Wl.v0 + y,
        );
      }
    }
    for (let i = 0; i < nx - 1; i++)
      for (let j = Math.max(j0[i], j0[i + 1]); j < Math.min(j1[i], j1[i + 1]); j++) {
        const a = j * nx + i,
          b = a + 1,
          c2 = a + nx,
          d = c2 + 1;
        //
        if (Math.abs(D[a] - D[d]) < Math.abs(D[b] - D[c2])) O.I.push(id[a], id[b], id[d], id[a], id[d], id[c2]);
        else O.I.push(id[a], id[b], id[c2], id[b], id[d], id[c2]);
      }
    const G = Math.max(2, Math.round(1.5 / STEP));
    for (let i = 0; i + G < nx; i += G)
      for (let j = 0; j + G < rows; j += G) {
        const jj = Math.max(j, j0[i], j0[i + G]),
          jt = Math.min(j + G, j1[i], j1[i + G]);
        if (jt <= jj) continue;
        const a = id[jj * nx + i],
          b = id[jj * nx + i + G],
          c2 = id[jt * nx + i],
          d = id[jt * nx + i + G];
        O.I2.push(a, b, d, a, d, c2);
      }
    //
    if (c.cap) {
      const cp = (s, q) => {
        const x = clamp(s, 0, n - 1.001),
          i = x | 0;
        return mix(c.cap[i * 4 + q], c.cap[i * 4 + 4 + q], x - i);
      };
      const R_ = 6;
      let prev = null;
      for (let i = 0; i < nx; i += 2) {
        const s = i * STEP;
        if (!c.cap[Math.round(s) * 4 + 3]) {
          prev = null;
          continue;
        }
        const k = j1[i] * nx + i,
          d0 = D[k],
          y0 = j1[i] * STEP,
          y1 = Math.min(y0, cp(s, 1)),
          d1 = Math.min(d0, Math.max(0.5, cp(s, 2))),
          row = [];
        const fall = Math.atan2(y0 - y1, Math.max(0.1, d0 - d1)),
          ny_ = Math.cos(fall),
          nh = -Math.sin(fall);
        for (let r = 0; r <= R_; r++) {
          const t = r / R_,
            bump =
              Math.sin(t * Math.PI) *
              Math.min(1, (y0 - y1) / 3) *
              (0.5 + 0.5 * Math.sin(s * 1.3 + r * 2.1) * Math.sin(s * 0.37));
          const d = mix(d0, d1, t * t * 0.6 + t * 0.4) - bump * 0.4,
            y = mix(y0, y1, t) + bump * 0.6;
          const x = Fr.X[i] + Fr.NX[i] * d,
            z = Fr.Z[i] + Fr.NZ[i] * d;
          row.push(
            r === 0
              ? id[k]
              : O.v(
                  x,
                  Wl.y0 + y,
                  z,
                  Fr.NX[i] * nh,
                  ny_,
                  Fr.NZ[i] * nh,
                  0,
                  Fr.NX[i],
                  0,
                  Fr.NZ[i],
                  CRAG,
                  230,
                  255 * sat(Lt.sky(x, z) * 1.3),
                  128 + 127 * Fr.NZ[i],
                  160,
                  0,
                  128,
                  0,
                  128 - 127 * Fr.NX[i],
                  Wl.u0 + s,
                  Wl.v0 + Math.max(0.5, y0 - 3 - r * 0.8),
                ),
          );
        }
        if (prev)
          for (let r = 0; r < R_; r++) {
            const a = prev[r],
              b = row[r],
              c2 = prev[r + 1],
              d = row[r + 1];
            O.I.push(a, b, d, a, d, c2);
            O.I2.push(a, b, d, a, d, c2);
          }
        prev = row;
      }
    }
    covers.push({ Fr, nx, rows, D, j0, j1, Wl, cut: c.cut && R.floor ? (x, z) => cutAt(R.floor, x, z) : null });
    //
    for (let f = 0; f < c.nf; f++) {
      const fs = c.fs,
        [fx, fz, fc] = c.fo[f],
        A = c.fans.subarray(f * fs * fs * 2, (f + 1) * fs * fs * 2),
        M = A.subarray(fs * fs),
        base = O.n;
      for (let j = 0; j < fs; j++)
        for (let i = 0; i < fs; i++) {
          const k = j * fs + i,
            y = A[k],
            x = fx + i * fc,
            z = fz + j * fc;
          const hx = A[j * fs + Math.min(fs - 1, i + 1)] - A[j * fs + Math.max(0, i - 1)],
            hz = A[Math.min(fs - 1, j + 1) * fs + i] - A[Math.max(0, j - 1) * fs + i];
          let ax = -hx,
            ay = 2 * fc,
            az = -hz;
          const l = Math.hypot(ax, ay, az);
          ax /= l;
          ay /= l;
          az /= l;
          const o =
            O.v(
              x,
              y,
              z,
              ax,
              ay,
              az,
              0,
              ax,
              ay,
              az,
              TALUS,
              240,
              255 * sat(Lt.sky(x, z) * 1.3),
              255,
              128,
              0,
              80,
              0,
              255,
            ) * 32;
          O.U[o + 28] = 0;
          O.U[o + 29] = 128;
          O.U[o + 30] = 128;
          O.U[o + 31] = 0;
        }
      for (let j = 0; j < fs - 1; j++)
        for (let i = 0; i < fs - 1; i++) {
          const k = j * fs + i;
          if (!(M[k] || M[k + 1] || M[k + fs] || M[k + fs + 1])) continue;
          const a = base + k,
            b = a + 1,
            c2 = a + fs,
            d = c2 + 1;
          O.I.push(a, c2, b, b, c2, d);
        }
    }
    stones(O, c.stones, c.ns, Lt);
  }
  if (R.floor) {
    floorMesh(O, R.floor, Lt);
    stones(O, R.floor.stones, R.floor.ns, Lt);
  }
  return { O, covers };
}

//
function shapes() {
  let sd = 99;
  const r = () => (sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0) / 4294967296;
  const out = [];
  for (let m = 0; m < 12; m++) {
    //
    const e = [1, 0.45 + 0.4 * r(), 0.6 + 0.35 * r()],
      pl = [];
    for (let a = 0; a < 3; a++)
      for (const sg of [-1, 1]) {
        const n = [r() * 0.4 - 0.2, r() * 0.4 - 0.2, r() * 0.4 - 0.2];
        n[a] = sg;
        const l = Math.hypot(...n);
        pl.push([n[0] / l, n[1] / l, n[2] / l, e[a] * (0.85 + 0.2 * r())]);
      }
    for (let q = 0; q < 7; q++) {
      const n = [r() * 2 - 1, r() * 1.6 - 0.4, r() * 2 - 1],
        l = Math.hypot(...n) || 1;
      const u = n.map((v) => v / l);
      const ext = Math.abs(u[0]) * e[0] + Math.abs(u[1]) * e[1] + Math.abs(u[2]) * e[2];
      pl.push([...u, ext * (0.62 + 0.2 * r())]);
    }
    out.push(hull(pl));
  }
  return out;
}
function hull(pl) {
  //
  const c = (i) => [0, 1, 2].map((a) => ((i >> a) & 1 ? 3 : -3));
  let F = [
    [1, 3, 7, 5],
    [0, 4, 6, 2],
    [2, 6, 7, 3],
    [0, 1, 5, 4],
    [4, 5, 7, 6],
    [0, 2, 3, 1],
  ].map((q) => q.map(c));
  for (const [a, b, cc, d] of pl) {
    const G = [],
      cap = [];
    for (const f of F) {
      const o = [];
      for (let i = 0; i < f.length; i++) {
        const p = f[i],
          q = f[(i + 1) % f.length],
          dp = a * p[0] + b * p[1] + cc * p[2] - d,
          dq = a * q[0] + b * q[1] + cc * q[2] - d;
        if (dp <= 0) o.push(p);
        if (dp * dq < 0) {
          const t = dp / (dp - dq),
            x = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
          o.push(x);
          if (!cap.some((v) => Math.hypot(v[0] - x[0], v[1] - x[1], v[2] - x[2]) < 1e-4)) cap.push(x);
        }
      }
      if (o.length > 2) G.push(o);
    }
    if (cap.length > 2) {
      const m = [0, 1, 2].map((k) => cap.reduce((s, v) => s + v[k], 0) / cap.length);
      let u = Math.abs(b) < 0.9 ? [-cc, 0, a] : [b, -a, 0];
      const ul = Math.hypot(...u);
      u = u.map((v) => v / ul);
      const w = [b * u[2] - cc * u[1], cc * u[0] - a * u[2], a * u[1] - b * u[0]];
      const an = (p) =>
        Math.atan2(
          (p[0] - m[0]) * w[0] + (p[1] - m[1]) * w[1] + (p[2] - m[2]) * w[2],
          (p[0] - m[0]) * u[0] + (p[1] - m[1]) * u[1] + (p[2] - m[2]) * u[2],
        );
      G.push(cap.sort((p, q) => an(p) - an(q)));
    }
    F = G;
  }
  return F.map((f) => {
    const p = f[0],
      q = f[1],
      s = f[2],
      ux = q[0] - p[0],
      uy = q[1] - p[1],
      uz = q[2] - p[2],
      vx = s[0] - p[0],
      vy = s[1] - p[1],
      vz = s[2] - p[2];
    let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const l = Math.hypot(...n) || 1;
    return { f, n: n.map((v) => v / l) };
  });
}
//
function stones(O, S, ns, Lt) {
  const K = shapes();
  for (let i = 0; i < ns; i++) {
    const o = i * 8,
      x = S[o],
      y = S[o + 1],
      z = S[o + 2],
      r = S[o + 3],
      cy = Math.cos(S[o + 4]),
      sy = Math.sin(S[o + 4]),
      ct = Math.cos(S[o + 5]),
      st = Math.sin(S[o + 5]),
      tone = S[o + 6],
      K0 = K[(S[o + 7] | 0) % K.length];
    const sky = 255 * sat(Lt.sky(x, z) * 1.4 + 0.1),
      X = (a, b, c) => {
        const b2 = b * ct - c * st,
          c2 = b * st + c * ct;
        return [a * cy + c2 * sy, b2, -a * sy + c2 * cy];
      };
    for (const { f, n } of K0) {
      const N = X(n[0], n[1], n[2]);
      if (N[1] < -0.6) continue;
      const v0 = O.n;
      for (const p of f) {
        const q = X(p[0] * r, p[1] * r, p[2] * r),
          hgt = sat(0.5 + q[1] / r);
        const w =
          O.v(
            x + q[0],
            y + q[1],
            z + q[2],
            N[0],
            N[1],
            N[2],
            0.3,
            0,
            1,
            0,
            -1,
            255 * (0.45 + 0.55 * hgt) * (0.75 + 0.25 * sat(N[1] + 0.5)),
            sky,
            255,
            100,
            b8(tone > 0.7 ? 0.6 : 0.1),
            120,
            0,
            0,
          ) * 32;
        O.U[w + 28] = 0;
        O.U[w + 29] = (i * 37) & 255;
        O.U[w + 30] = b8(tone + 0.2 * N[1]);
        O.U[w + 31] = b8((1 - hgt) * 0.4);
      }
      for (let k = 1; k < f.length - 1; k++) {
        O.I.push(v0, v0 + k, v0 + k + 1);
        if (r > 0.7) O.I2.push(v0, v0 + k, v0 + k + 1);
      }
    }
  }
}

//
export function hideBehind(covers, P, np) {
  const gone = new Uint8Array(np);
  for (const { Fr, nx, rows, D, j0, j1, Wl, cut } of covers) {
    let x0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      z1 = -1e9;
    const far = Wl.far || 40;
    for (let i = 0; i < nx; i += 4)
      for (const d of [0, far]) {
        const x = Fr.X[i] + Fr.NX[i] * d,
          z = Fr.Z[i] + Fr.NZ[i] * d;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
    x0 -= 2;
    z0 -= 2;
    const gw = Math.ceil(x1 - x0) + 3,
      gh = Math.ceil(z1 - z0) + 3,
      near = new Int32Array(gw * gh).fill(-1),
      best = new Float32Array(gw * gh).fill(1e9);
    for (let i = 0; i < nx; i += 2)
      for (let d = 0; d < far; d += 0.7) {
        const gi = Math.round(Fr.X[i] + Fr.NX[i] * d - x0),
          gj = Math.round(Fr.Z[i] + Fr.NZ[i] * d - z0);
        for (let b = -1; b <= 1; b++)
          for (let a = -1; a <= 1; a++) {
            const ii = gi + a,
              jj = gj + b;
            if (ii < 0 || jj < 0 || ii >= gw || jj >= gh) continue;
            const e = a * a + b * b,
              k = jj * gw + ii;
            if (e < best[k]) {
              best[k] = e;
              near[k] = i;
            }
          }
      }
    const q = Math.max(1, Math.round(1 / STEP));
    for (let v = 0; v < np; v++) {
      const x = P[v * 3],
        y = P[v * 3 + 1],
        z = P[v * 3 + 2],
        gi = Math.round(x - x0),
        gj = Math.round(z - z0);
      if (gi < 0 || gj < 0 || gi >= gw || gj >= gh) continue;
      let i = near[gj * gw + gi];
      if (i < 0) continue;
      for (let it = 0; it < 8; it++) {
        const o = (x - Fr.X[i]) * Fr.NZ[i] - (z - Fr.Z[i]) * Fr.NX[i];
        if (Math.abs(o) < STEP) break;
        i = clamp(i + Math.round(clamp(o, -2, 2) / STEP), 0, nx - 1);
      }
      const o = (x - Fr.X[i]) * Fr.NZ[i] - (z - Fr.Z[i]) * Fr.NX[i];
      if (Math.abs(o) > 1) continue;
      const j = Math.round((y - Wl.y0) / STEP),
        up = (j - j0[i]) * STEP,
        dn = (j1[i] - j) * STEP;
      if (up < 1.5 || dn < 2.5) continue;
      const edge = Math.min(i, nx - 1 - i) * STEP;
      if (edge < 2) continue;
      const d = (x - Fr.X[i]) * Fr.NX[i] + (z - Fr.Z[i]) * Fr.NZ[i];
      let m = 1e9,
        mx = -1e9;
      for (let b = -q; b <= q; b += q)
        for (let a = -q; a <= q; a += q) {
          const e = D[clamp(j + b, 0, rows - 1) * nx + clamp(i + a, 0, nx - 1)];
          if (e) {
            if (e < m) m = e;
            if (e > mx) mx = e;
          }
        }
      if (m > 1e8) continue;
      if (d > mx + 14) {
        if (cut && cut(x, z) && edge > 6 && dn > 4) gone[v] = 1;
        continue;
      }
      if (edge > 6 && up > 5 && dn > 7 && d > m - 6) {
        gone[v] = 1;
        continue;
      }
      const lim = m - 0.7;
      if (d > lim) {
        const t = (d - lim) * ss(2, 5, edge) * ss(1.5, 4, up);
        P[v * 3] -= Fr.NX[i] * t;
        P[v * 3 + 2] -= Fr.NZ[i] * t;
      }
    }
  }
  return gone;
}

//
export function joinCrags(O, buf, out, ib2, gone, vert) {
  const n0 = buf.byteLength / 32,
    vb = new ArrayBuffer(buf.byteLength + O.n * 32),
    U = new Uint8Array(vb);
  U.set(new Uint8Array(buf));
  U.set(new Uint8Array(O.buf, 0, O.n * 32), buf.byteLength);
  const cat = (A, B) => {
    const C = new Uint32Array(A.length + B.length);
    let w = 0;
    for (let t = 0; t < A.length; t += 3) {
      if (gone[vert[A[t]]] && gone[vert[A[t + 1]]] && gone[vert[A[t + 2]]]) continue;
      C[w++] = A[t];
      C[w++] = A[t + 1];
      C[w++] = A[t + 2];
    }
    for (let i = 0; i < B.length; i++) C[w++] = B[i] + n0;
    return C.slice(0, w);
  };
  return { vb, ib: cat(out, O.I), ib2: cat(ib2, O.I2) };
}

export { stones as cragStones };
