import { rng, clamp } from './noise.js';
const TAU = Math.PI * 2;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const GUST = {
  uh: 3.0,
  c: 3.6,
  len: 64,
  wid: 48,
  na: 256,
  nc: 128,
  turb: 0.5,
  cls: [
    { f: 1.1, zeta: 0.3, k: 0.024, max: 0.55 },
    { f: 1.9, zeta: 0.3, k: 0.018, max: 0.45 },
    { f: 2.4, zeta: 0.2, k: 0.012, max: 0.3 },
  ],
  tex: 128,
  cycles: 8,
  buff: 0.06,
};
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) {
      let t = re[i];
      re[i] = re[j];
      re[j] = t;
      t = im[i];
      im[i] = im[j];
      im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (2 * Math.PI) / len,
      wr = Math.cos(a),
      wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1,
        ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const p = i + k,
          q = p + len / 2,
          xr = re[q] * cr - im[q] * ci,
          xi = re[q] * ci + im[q] * cr;
        re[q] = re[p] - xr;
        im[q] = im[p] - xi;
        re[p] += xr;
        im[p] += xi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}

function noise(nx, ny, amp, R) {
  const re = new Float64Array(nx * ny),
    im = new Float64Array(nx * ny);
  for (let y = 0; y < ny; y++)
    for (let x = 0; x < nx; x++) {
      const kx = x < nx / 2 ? x : x - nx,
        ky = y < ny / 2 ? y : y - ny,
        a = amp(kx, ky);
      if (!(a > 0)) continue;
      const m = a * Math.sqrt(-2 * Math.log(R() + 1e-12)),
        p = TAU * R();
      re[y * nx + x] = m * Math.cos(p);
      im[y * nx + x] = m * Math.sin(p);
    }
  for (let y = 0; y < ny; y++) fft(re.subarray(y * nx, y * nx + nx), im.subarray(y * nx, y * nx + nx));
  const cr = new Float64Array(ny),
    ci = new Float64Array(ny);
  for (let x = 0; x < nx; x++) {
    for (let y = 0; y < ny; y++) {
      cr[y] = re[y * nx + x];
      ci[y] = im[y * nx + x];
    }
    fft(cr, ci);
    for (let y = 0; y < ny; y++) re[y * nx + x] = cr[y];
  }
  let s = 0;
  for (let i = 0; i < re.length; i++) s += re[i] * re[i];
  s = 1 / Math.sqrt(s / re.length || 1);
  for (let i = 0; i < re.length; i++) re[i] *= s;
  return re;
}

const band =
  (len, wid, lo, hi, stretch = 1) =>
  (kx, ky) => {
    const k = Math.hypot(kx / len, ky / wid / stretch);
    if (!k) return 0;
    const l = 1 / k;
    return l < lo || l > hi ? 0 : Math.pow(l, 5 / 6 + 0.5) * smooth(lo, lo * 1.5, l);
  };

function respond(u, n, dt, f, zeta, out) {
  const w = TAU * f,
    sub = Math.max(1, Math.ceil((w * dt) / 0.3)),
    h = dt / sub,
    loops = Math.min(6, Math.ceil(4 / (zeta * w) / (n * dt))),
    w2 = w * w,
    c = 2 * zeta * w;
  let x = u[0],
    v = 0;
  for (let l = 0; l <= loops; l++)
    for (let i = n - 1; i >= 0; i--) {
      const a = u[(i + 1) % n],
        b = u[i];
      for (let s = 1; s <= sub; s++) {
        const e = a + ((b - a) * s) / sub;
        v += (w2 * (e - x) - c * v) * h;
        x += v * h;
      }
      if (l === loops) out[i] = x;
    }
}

export const equil = (P, u) => {
  const c = (P.k * u * u) / P.max;
  return (P.max * c) / Math.pow(1 + Math.pow(c, 1.5), 1 / 1.5);
};

function sweeps(F, C, nx, ny, len, wid, count, size, R, strength) {
  const da = len / nx,
    dc = wid / ny;
  for (let k = 0; k < count; k++) {
    const L = size[0] * (0.6 + 0.9 * R()),
      W = size[1] * (0.6 + 0.9 * R()),
      s = strength * (0.5 + 1.0 * R() * R()),
      skew = (R() - 0.5) * 0.9,
      side = (R() - 0.5) * 1.2,
      bow = 0.3 * R();
    const ia = Math.ceil((3.2 * L) / da),
      ic = Math.ceil((2.2 * W) / dc),
      i0 = (R() * nx) | 0,
      j0 = (R() * ny) | 0;
    for (let j = -ic; j <= ic; j++) {
      const y = (j * dc) / W,
        gy = Math.exp(-y * y * 1.3) * smooth(2.2, 1.6, Math.abs(y));
      if (gy < 0.005) continue;
      const row = ((((j0 + j) % ny) + ny) % ny) * nx;
      for (let i = -ia; i <= ia / 2; i++) {
        const x = (i * da) / L + skew * y * 0.4 + bow * y * y;
        const g = x > 0 ? Math.exp(-(x * x) / 0.1) : Math.exp(x * 1.4) * smooth(-2.8, -1.8, x);
        if (g < 0.003) continue;
        const o = row + ((((i0 + i) % nx) + nx) % nx);
        F[o] += s * g * gy;
        if (C) C[o] += s * g * gy * (side + 0.6 * y);
      }
    }
  }
}
export function stats(A) {
  let m = 0,
    q = 0;
  for (let i = 0; i < A.length; i++) m += A[i];
  m /= A.length;
  for (let i = 0; i < A.length; i++) q += (A[i] - m) ** 2;
  return [m, Math.sqrt(q / A.length)];
}
const normalise = (A) => {
  const [m, s] = stats(A);
  for (let i = 0; i < A.length; i++) A[i] = (A[i] - m) / (s || 1);
  return A;
};

function motionTex(R, fh, zeta, vm) {
  return noise(
    GUST.tex,
    GUST.tex,
    (kx, ky) => {
      const r = Math.hypot(kx, ky) / GUST.cycles;
      if (r < 0.3 || r > 2) return 0;
      return (
        (Math.sqrt(vm / Math.pow(1 + (r * fh) / vm, 5 / 3)) / Math.hypot(1 - r * r, 2 * zeta * r)) * smooth(0.3, 0.6, r)
      );
    },
    R,
  );
}

export function buildGusts(dir, speed, seed = 11) {
  const G = GUST,
    R = rng(seed),
    sc = clamp(speed / 4, 0, 1.8);
  const c = G.c * clamp(0.6 + speed / 10, 0.7, 1.5);
  const nx = G.na,
    ny = G.nc,
    N = nx * ny,
    T = G.tex * G.tex;
  const data = new Float32Array((2 + 2 * N + T) * 4);
  const broad = noise(nx, ny, band(G.len, G.wid, 10, 40, 1.2), R),
    fine = noise(nx, ny, band(G.len, G.wid, 1.6, 5, 1.8), R),
    cross = noise(nx, ny, band(G.len, G.wid, 2, 9), R);
  const sw = new Float64Array(N),
    swc = new Float64Array(N);
  sweeps(sw, swc, nx, ny, G.len, G.wid, 220, [2.4, 2.6], R, 1);
  const U = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const env = smooth(-1.3, 1.3, broad[i]);
    U[i] = 0.45 * broad[i] + 2.4 * Math.sqrt(sw[i]) * (0.6 + 0.7 * env) + 0.22 * fine[i] * (0.7 + 0.5 * env);
  }
  normalise(U);
  const [cm, cs] = stats(swc);
  const rows = G.cls.map(() => new Float64Array(nx)),
    rowc = new Float64Array(nx),
    out = new Float64Array(nx),
    dt = G.len / nx / c,
    U0 = G.uh * sc;
  const along = new Float32Array(N),
    A = 8,
    B = 8 + N * 4,
    M = 8 + 2 * N * 4;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const o = j * nx + i,
        u = Math.max(0.35 * U0, U0 * (1 + G.turb * U[o]));
      G.cls.forEach((P, q) => (rows[q][i] = equil(P, u)));
      rowc[i] = (0.5 * rows[0][i] + 0.03 * sc) * 0.32 * (0.7 * cross[o] + (0.5 * (swc[o] - cm)) / (cs || 1));
      data[A + o * 4 + 2] = clamp(0.5 + 0.3 * U[o], 0, 1);
      data[B + o * 4 + 1] = clamp(0.5 + 0.3 * broad[o], 0, 1);
    }
    const put = [A, A + 3, B];
    G.cls.forEach((P, q) => {
      respond(rows[q], nx, dt, P.f, P.zeta, out);
      for (let i = 0; i < nx; i++) {
        data[put[q] + (j * nx + i) * 4] = out[i];
        if (!q) along[j * nx + i] = out[i];
      }
    });
    respond(rowc, nx, dt, G.cls[0].f * 1.08, G.cls[0].zeta, out);
    for (let i = 0; i < nx; i++) data[A + (j * nx + i) * 4 + 1] = out[i];
  }
  const [gm] = stats(along);
  for (let k = 0; k < 4; k++) {
    const t = motionTex(R, 1.3, 0.3, 3);
    for (let i = 0; i < T; i++) data[M + i * 4 + k] = t[i];
  }
  data.set([dir[0], dir[1], c, gm, G.len, G.wid, G.buff * sc, 1]);
  return data;
}
export const gustWGSL = (b) => /*wgsl*/ `
@group(1) @binding(${b}) var<storage, read> bwG: array<vec4f>;
fn bwTile(b: u32, nx: u32, ny: u32, uv: vec2f) -> vec4f {
  let n = vec2f(f32(nx), f32(ny)); let q = fract(uv) * n; let i = min(vec2u(q), vec2u(nx - 1u, ny - 1u));
  let w = q - vec2f(i); let j = (i + 1u) % vec2u(nx, ny);
  return mix(mix(bwG[b + i.y * nx + i.x], bwG[b + i.y * nx + j.x], w.x), mix(bwG[b + j.y * nx + i.x], bwG[b + j.y * nx + j.x], w.x), w.y);
}
fn bwUV(xz: vec2f, t: f32) -> vec2f {
  let h = bwG[0]; let s = bwG[1]; let d = h.xy;
  return vec2f((dot(xz, d) - h.z * t) / s.x, dot(xz, vec2f(-d.y, d.x)) / s.y);
}
fn bwWorld(v: vec2f) -> vec2f { let d = bwG[0].xy; return d * v.x + vec2f(-d.y, d.x) * v.y; }
fn bwWalk(seed: f32, f: f32, t: f32) -> vec4f {
  let a = seed * 6.2831853 + 0.37;
  return bwTile(${2 + 2 * GUST.na * GUST.nc}u, ${GUST.tex}u, ${GUST.tex}u, vec2f(fract(seed * 7.13), fract(seed * 3.71 + 0.2)) + vec2f(cos(a), sin(a)) * (f * t / ${GUST.cycles}.0));
}
fn bwGust(xz: vec2f, t: f32) -> f32 { return bwTile(2u, ${GUST.na}u, ${GUST.nc}u, bwUV(xz, t)).z; }
fn bwSway(xz: vec2f, seed: f32, cls: u32, f: f32, t: f32) -> vec3f {
  let uv = bwUV(xz, t - 0.35 * fract(seed * 3.3));
  let m = bwTile(2u, ${GUST.na}u, ${GUST.nc}u, uv);
  var a = m.x;
  if (cls == 1u) { a = m.w; } else if (cls == 2u) { a = bwTile(${2 + GUST.na * GUST.nc}u, ${GUST.na}u, ${GUST.nc}u, uv).x; }
  let w = bwWalk(seed, f, t).xy * (bwG[1].z * (0.35 + 1.5 * m.z * m.z + 2.0 * max(m.x, 0.0)));
  let k = 0.75 + 0.5 * fract(seed * 17.31);
  return vec3f(bwWorld(vec2f(a, m.y * select(1.0, 0.5, cls == 2u)) * k + w * vec2f(1.0, 0.8)), m.z);
}
`;
