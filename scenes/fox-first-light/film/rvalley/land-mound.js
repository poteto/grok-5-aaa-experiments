export const MOUND = { k: 1.1, swell: 0.5, size: 30 };

const N = 512,
  M = N - 1;
function rng(s) {
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = Math.imul(t ^ (t >>> 7), 61 | t) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const b8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const sm = (a, b, x) => {
  const t = (x - a) / (b - a);
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
};
function pnoise(px, py, R) {
  const gx = new Float32Array(px * py),
    gy = new Float32Array(px * py);
  for (let i = 0; i < px * py; i++) {
    const a = R() * 6.2832;
    gx[i] = Math.cos(a);
    gy[i] = Math.sin(a);
  }
  return (u, v) => {
    const x = u * px,
      y = v * py,
      i = Math.floor(x),
      j = Math.floor(y),
      fx = x - i,
      fy = y - j;
    const a = ((i % px) + px) % px,
      b = ((j % py) + py) % py,
      a1 = (a + 1) % px,
      b1 = (b + 1) % py;
    const sx = fx * fx * (3 - 2 * fx),
      sy = fy * fy * (3 - 2 * fy);
    let k = b * px + a;
    const n0 = gx[k] * fx + gy[k] * fy;
    k = b * px + a1;
    const n1 = gx[k] * (fx - 1) + gy[k] * fy;
    k = b1 * px + a;
    const n2 = gx[k] * fx + gy[k] * (fy - 1);
    k = b1 * px + a1;
    const n3 = gx[k] * (fx - 1) + gy[k] * (fy - 1);
    return 1.6 * ((n0 + (n1 - n0) * sx) * (1 - sy) + (n2 + (n3 - n2) * sx) * sy);
  };
}
function blurW(a, r) {
  const t = new Float32Array(N * N),
    o = new Float32Array(N * N),
    w = 1 / (2 * r + 1);
  for (let j = 0; j < N; j++) {
    let s = 0;
    for (let i = -r; i <= r; i++) s += a[j * N + (i & M)];
    for (let i = 0; i < N; i++) {
      t[j * N + i] = s * w;
      s += a[j * N + ((i + r + 1) & M)] - a[j * N + ((i - r) & M)];
    }
  }
  for (let i = 0; i < N; i++) {
    let s = 0;
    for (let j = -r; j <= r; j++) s += t[(j & M) * N + i];
    for (let j = 0; j < N; j++) {
      o[j * N + i] = s * w;
      s += t[((j + r + 1) & M) * N + i] - t[((j - r) & M) * N + i];
    }
  }
  return o;
}
const at = (A, i, j) => A[(j & M) * N + (i & M)];

export function moundLayer() {
  const R = rng(4242);
  const w1 = pnoise(3, 3, R),
    z1 = pnoise(3, 4, R),
    z2 = pnoise(6, 8, R);
  const d1 = pnoise(3, 5, R),
    d3 = pnoise(10, 30, R),
    c1 = pnoise(5, 5, R),
    c2 = pnoise(32, 32, R);
  const H = new Float32Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const u0 = i / N,
        v0 = j / N,
        u = u0 + 0.05 * w1(u0, v0),
        v = v0 + 0.05 * w1(v0 + 0.4, u0);
      H[j * N + i] = d1(u, v) * 0.8 + c1(u, v) * 0.4 + d3(u, v) * 0.12 * sm(-0.2, 0.5, z2(u0, v0));
    }
  const drift = (len, wid, hgt) => {
    const x = R() * N,
      y = R() * N,
      bend = (R() - 0.5) * 0.8,
      tilt = (R() - 0.5) * 0.3,
      ph = R() * 6;
    if (z1(x / N, y / N) + (R() - 0.5) < -0.45) return;
    const my = Math.ceil(wid * 2 + len * 0.15);
    for (let i = -Math.ceil(len); i <= len; i++) {
      const t = i / len,
        env = Math.pow(Math.max(0, 1 - t * t), 0.8),
        cy = bend * wid * (t * t - 0.3) + tilt * i + wid * 0.12 * Math.sin(t * 5 + ph);
      for (let j = -my; j <= my; j++) {
        const q = (j - cy) / (wid * (0.35 + 0.65 * env));
        const pr = q < 0 ? Math.max(0, 1 + q / 1.6) : Math.max(0, 1 - q / 0.6);
        if (pr <= 0) continue;
        const k = ((Math.floor(y) + j) & M) * N + ((Math.floor(x) + i) & M);
        H[k] += hgt * env * (q < 0 ? pr * pr * (3 - 2 * pr) : pr);
      }
    }
  };
  for (let c = 0; c < 26; c++) drift(50 + R() * 70, 16 + R() * 14, 0.5 + R() * 0.5);
  for (let c = 0; c < 70; c++) drift(18 + R() * 30, 6 + R() * 6, 0.15 + R() * 0.25);
  const K = new Float32Array(N * N).fill(1),
    g1 = pnoise(4, 4, R);
  const S = [];
  for (let c = 0; c < 600 && S.length < 44; c++) {
    const x = R() * N,
      y = R() * N;
    const g = g1(x / N, y / N);
    if (g + (R() - 0.5) * 0.6 < 0.25) continue;
    S.push([x, y, 4 + R() * R() * 7, R()]);
  }
  S.forEach((s, i) => s.push((i + 0.5) / S.length));
  for (const [x, y, r, e, rank] of S) {
    const ex = 1.0 + e * 0.7,
      m = Math.ceil(r * 2.2);
    for (let j = -m; j <= m; j++)
      for (let i = -m; i <= m; i++) {
        const k = ((Math.floor(y) + j) & M) * N + ((Math.floor(x) + i) & M);
        const d =
          (Math.abs(i / ex) * 0.6 + Math.abs(j) * (j > 0 ? 1.6 : 1.0) * 0.6 + Math.hypot(i / ex, j) * 0.4) / r +
          0.6 * c2((x + i * 2) / N, (y + j * 2) / N);
        if (d < 1) K[k] = Math.min(K[k], rank * 0.8 + 0.05);
      }
  }
  const A = blurW(blurW(H, 1), 1),
    B = blurW(blurW(H, 10), 10),
    out = new Uint8Array(N * N * 4);
  const L = new Float32Array(N * N),
    G = new Float32Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i,
        gx = (at(A, i + 1, j) - at(A, i - 1, j)) * 6,
        gy = (at(A, i, j + 1) - at(A, i, j - 1)) * 6;
      L[k] = -gx * 0.9 + gy * 0.5;
      G[k] = (H[k] - B[k]) * 0.8 + gy * 0.9;
    }
  const norm = (X) => {
    let m = 0,
      q = 0;
    for (const v of X) {
      m += v;
      q += v * v;
    }
    m /= X.length;
    const s = 1 / Math.sqrt(Math.max(q / X.length - m * m, 1e-8));
    return (v) => 0.5 + 0.5 * Math.tanh((v - m) * s * 0.45);
  };
  const nl = norm(L),
    ng = norm(G),
    nh = norm(H);
  for (let k = 0; k < N * N; k++) {
    out[k * 4] = b8(nl(L[k]));
    out[k * 4 + 1] = b8(ng(G[k]));
    out[k * 4 + 2] = b8(nh(H[k]));
    out[k * 4 + 3] = b8(K[k]);
  }
  return out;
}

const f = (v) => (+v).toFixed(3);
export const MOUND_HEAD = /* wgsl */ `
// x weight on the mound, y weight on the swells behind the lip
fn mdW(wp: vec3f) -> vec2f {
  let R = length(wp.xz);
  if (R < 75.0 || R > 330.0) { return vec2f(0.0); }
  let b = degrees(atan2(wp.x, -wp.z));
  let mound = smoothstep(-19.0, -14.0, b) * (1.0 - smoothstep(2.0, 8.0, b)) * smoothstep(85.0, 110.0, R) * (1.0 - smoothstep(230.0, 320.0, R));
  let swell = smoothstep(-48.0, -42.0, b) * (1.0 - smoothstep(-19.0, -14.0, b)) * smoothstep(80.0, 100.0, R) * (1.0 - smoothstep(170.0, 220.0, R));
  return vec2f(mound, swell);
}
`;

export const MOUND_BODY = /* wgsl */ `
  if (VU[3].x > 0.0) {
    let mw = mdW(wp) * VU[3].x;
    let mk = mw.x * ${f(MOUND.k)} + mw.y * ${f(MOUND.swell)};
    if (mk > 0.0) {
      // laid across the view, drifts running along the contour and leaning with the slope
      let mq = vec2f(wp.x + wp.z * 0.25, -wp.y * 1.3 + wp.z * 0.22 + wp.x * 0.18);
      let S0 = ${f(MOUND.size)};
      let a = vDet(mq, 4, S0, fp);
      let bq = vec2f(mq.x * 0.98 + mq.y * 0.2, mq.y * 0.98 - mq.x * 0.2) + 17.0;
      let c = vDet(bq, 4, S0 * 2.1, fp);
      let e = vDet(mq * vec2f(1.0, 1.3) + 5.0, 4, S0 * 0.45, fp);
      let zone = smoothstep(0.3, 0.7, c.z);
      let lt = (a.x - 0.5) * 0.8 + (c.x - 0.5) * 1.2 + (e.x - 0.5) * 0.4 * zone;
      let sk = (a.y - 0.5) * 0.8 + (c.y - 0.5) * 1.3 + (e.y - 0.5) * 0.35 * zone;
      o.sun *= exp2(clamp(lt * 1.4, -1.0, 0.7) * mk);
      let ga = exp2(clamp((sk * 0.8 + lt * 0.6) * 1.2 + 0.1 * mw.x, -0.8, 0.8) * mk);
      o.amb *= ga * mix(vec3f(1.0), vec3f(0.95, 0.98, 1.05), saturate(1.0 - ga) * 2.0);
      // stones and tufts of scrub, gathered on the scoured backs of the drifts
      let sd = (0.3 + 0.5 * zone) * min(${f(MOUND.k)}, 1.0);
      let stn = (1.0 - smoothstep(sd - 0.04, sd + 0.04, a.w)) * step(0.01, sd) * smoothstep(0.3, 0.8, mw.x);
      o.sun *= 1.0 - 0.8 * stn; o.amb *= mix(vec3f(1.0), vec3f(0.36, 0.32, 0.3), stn);
    }
  }
`;

export function swellCrest(q, b, i, nz) {
  const x = q < 0 ? -q / 1.7 : q / 1.05;
  const body = x >= 1 ? 0 : q < 0 ? 1 - Math.pow(x, 1.6) : 1 - x * x * (3 - 2 * x) * 0.6 - 0.4 * x;
  const brk = 0.06 * nz(b / 1.6 + i * 9, 4.2) + 0.03 * (Math.abs(nz(b / 0.9, i * 5.1)) - 0.3);
  return Math.max(0, body * (0.9 + brk));
}
