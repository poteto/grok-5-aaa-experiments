import { dot, mad, mul, cross, norm, clamp, perp, lum, mix, ss } from './util.js';
export const EW = 1024,
  EH = 512,
  PAD = 0.06;
/*                                                                                                   */
function standIn(az, dep, full) {
  const hsh = (x, y) => {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const vn = (x, y) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      u = x - i,
      v = y - j,
      a = u * u * (3 - 2 * u),
      b = v * v * (3 - 2 * v);
    return mix(mix(hsh(i, j), hsh(i + 1, j), a), mix(hsh(i, j + 1), hsh(i + 1, j + 1), a), b);
  };
  const g = 1 / (dep + 0.25),
    x = Math.cos(az) * g * 1.6,
    y = Math.sin(az) * g * 1.6;
  let n = 0,
    w = 0.5,
    f = 1;
  for (let o = 0; o < 5; o++) {
    n += w * vn(x * f + o * 7, y * f);
    w *= 0.5;
    f *= 2.1;
  }
  const c = ss(0.45, 0.65, n),
    hz = Math.exp(-dep / 0.12);
  return [0, 1, 2].map((i) => mix(mix([0.03, 0.06, 0.12][i], 0.75, c), [0.3, 0.42, 0.62][i], hz * 0.8) * full);
}
export function earthMap(env, sky, full) {
  const up = norm(sky.up),
    ex = perp([1, 0, 0], up),
    ez = cross(up, ex),
    R = sky.radius;
  const W = env ? EW : 256,
    H = env ? EH : 128;
  const data = new Float32Array(W * H * 4);
  const src = env?.data,
    sw = env?.width,
    sh = env?.height;
  const fetch = (d, o) => {
    const u = ((Math.atan2(d[2], d[0]) / Math.PI) * 0.5 + 0.5) * sw - 0.5,
      v = clamp((Math.acos(clamp(d[1], -1, 1)) / Math.PI) * sh - 0.5, 0, sh - 1.001);
    const x0 = Math.floor(u),
      y0 = Math.floor(v),
      fx = u - x0,
      fy = v - y0;
    const xa = ((x0 % sw) + sw) % sw,
      xb = (xa + 1) % sw;
    const a = (y0 * sw + xa) * 3,
      b = (y0 * sw + xb) * 3,
      c = a + sw * 3,
      e = b + sw * 3;
    for (let i = 0; i < 3; i++) {
      const q = mix(mix(src[a + i], src[b + i], fx), mix(src[c + i], src[e + i], fx), fy);
      data[o + i] = Number.isFinite(q) ? Math.max(0, q) : 0;
    }
  };
  const inset = env ? (2.5 * Math.PI * 2) / sw : 0;
  for (let y = 0; y < H; y++) {
    const dep = Math.max(inset, (((y + 0.5) / H - PAD) / (1 - PAD)) * R),
      th = R - dep,
      ct = -Math.cos(th),
      st = Math.sin(th);
    for (let x = 0; x < W; x++) {
      const az = ((x + 0.5) / W) * Math.PI * 2,
        o = (y * W + x) * 4;
      if (env) {
        const ca = Math.cos(az) * st,
          sa = Math.sin(az) * st;
        fetch(
          [
            up[0] * ct + ex[0] * ca + ez[0] * sa,
            up[1] * ct + ex[1] * ca + ez[1] * sa,
            up[2] * ct + ex[2] * ca + ez[2] * sa,
          ],
          o,
        );
      } else data.set(standIn(az, dep, full), o);
      data[o + 3] = 1;
    }
  }
  {
    const s = W / 128,
      bw = 128,
      bh = 64,
      A = new Float32Array(bw * bh),
      Bf = new Float32Array(bw * bh);
    for (let y = 0; y < bh; y++)
      for (let x = 0; x < bw; x++) {
        let a = 0;
        for (let j = 0; j < s; j += 2)
          for (let i = 0; i < s; i += 2) {
            const o = ((y * s + j) * W + x * s + i) * 4;
            a += 0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2];
          }
        A[y * bw + x] = a / ((s * s) / 4);
      }
    const R2 = 5;
    for (let y = 0; y < bh; y++)
      for (let x = 0; x < bw; x++) {
        let a = 0;
        for (let i = -R2; i <= R2; i++) a += A[y * bw + ((x + i + bw) % bw)];
        Bf[y * bw + x] = a / (2 * R2 + 1);
      }
    for (let y = 0; y < bh; y++)
      for (let x = 0; x < bw; x++) {
        let a = 0;
        for (let i = -R2; i <= R2; i++) a += Bf[clamp(y + i, 0, bh - 1) * bw + x];
        A[y * bw + x] = a / (2 * R2 + 1);
      }
    for (let y = 0; y < H; y++) {
      const fy = clamp((y + 0.5) / s - 0.5, 0, bh - 1.001),
        y0 = Math.floor(fy),
        ty = fy - y0;
      for (let x = 0; x < W; x++) {
        const fx = (x + 0.5) / s - 0.5 + bw,
          x0 = Math.floor(fx),
          tx = fx - x0,
          xa = x0 % bw,
          xb = (xa + 1) % bw;
        data[(y * W + x) * 4 + 3] = mix(
          mix(A[y0 * bw + xa], A[y0 * bw + xb], tx),
          mix(A[(y0 + 1) * bw + xa], A[(y0 + 1) * bw + xb], tx),
          ty,
        );
      }
    }
  }
  const cw = 64,
    ch = 24,
    coarse = new Float32Array(cw * ch),
    all = [],
    mean = [0, 0, 0],
    limb = [0, 0, 0];
  let wsum = 0,
    lsum = 0;
  for (let j = 0; j < ch; j++)
    for (let i = 0; i < cw; i++) {
      let acc = 0,
        n = 0;
      const f = (j + 0.5) / ch,
        wgt = Math.sin(R * (1 - f));
      for (let b = 0; b < 4; b++)
        for (let a = 0; a < 4; a++) {
          const x = Math.floor(((i + (a + 0.5) / 4) / cw) * W),
            y = Math.min(H - 1, Math.floor((PAD + ((j + (b + 0.5) / 4) / ch) * (1 - PAD)) * H)),
            o = (y * W + x) * 4;
          acc += lum([data[o], data[o + 1], data[o + 2]]);
          n++;
          for (let c = 0; c < 3; c++) {
            mean[c] += data[o + c] * wgt;
            if (j === 0) limb[c] += data[o + c];
          }
          wsum += wgt;
          if (j === 0) lsum++;
        }
      coarse[j * cw + i] = acc / n;
      all.push(acc / n);
    }
  all.sort((a, b) => a - b);
  const lo = all[Math.floor(all.length * 0.1)],
    hi = Math.max(all[Math.floor(all.length * 0.95)], lo + 1e-4);
  const M = mean.map((v) => v / wsum);
  return { W, H, data, R, ex, ez, up, coarse, cw, ch, lo, hi, mean: M, limb: limb.map((v) => v / lsum), real: !!env };
}
/*                                                                               */
export function heading(E, F, O) {
  const d = mad(F.M, E.up, -dot(F.M, E.up)),
    az0 = Math.atan2(dot(d, E.ez), dot(d, E.ex));
  if (!F.turned || O.az != null) return az0 + ((O.az || 0) * Math.PI) / 180;
  const deep = Math.min(F.span * 0.6 * F.k, E.R * 0.8),
    wide = Math.min(F.width * F.kc, 3);
  let best = az0,
    bc = 1e9;
  for (let i = 0; i < E.cw; i++) {
    const az = ((i + 0.5) / E.cw) * Math.PI * 2;
    let m = 0,
      m2 = 0,
      rough = 0,
      n = 0,
      top = 0;
    for (let b = 0; b < 8; b++) {
      let prev = null;
      for (let a = 0; a < 12; a++) {
        const u = (az + (a / 11 - 0.5) * wide) / (Math.PI * 2),
          x = ((Math.floor(u * E.cw) % E.cw) + E.cw) % E.cw;
        const y = clamp(Math.floor(((((b + 0.5) / 8) * deep) / E.R) * E.ch), 0, E.ch - 1);
        const v = clamp((E.coarse[y * E.cw + x] - E.lo) / (E.hi - E.lo));
        m += v;
        m2 += v * v;
        n++;
        if (prev != null) rough += Math.abs(v - prev);
        prev = v;
        if (b < 3) top += v;
      }
    }
    m /= n;
    top /= 36;
    const sd = Math.sqrt(Math.max(0, m2 / n - m * m));
    const off = Math.abs(Math.atan2(Math.sin(az - az0), Math.cos(az - az0)));
    const c =
      4 * (m - O.cover) ** 2 + 2 * (top - O.cover - 0.1) ** 2 + (sd - 0.3) ** 2 * 3 + (0.2 * rough) / n + 0.02 * off;
    if (c < bc) {
      bc = c;
      best = az;
    }
  }
  return best;
}
/*                                                         */
export function patchMean(E, F, az) {
  const deep = Math.min(F.span * 0.6 * F.k, E.R * 0.8),
    wide = Math.min(F.width * F.kc, 3);
  let m = 0,
    n = 0;
  for (let b = 0; b < 8; b++)
    for (let a = 0; a < 12; a++) {
      const u = (az + (a / 11 - 0.5) * wide) / (Math.PI * 2),
        x = ((Math.floor(u * E.cw) % E.cw) + E.cw) % E.cw;
      const y = clamp(Math.floor(((((b + 0.5) / 8) * deep) / E.R) * E.ch), 0, E.ch - 1);
      m += E.coarse[y * E.cw + x];
      n++;
    }
  return m / n;
}
/*                                                    */
export function patchRange(E, F, az) {
  const deep = Math.min(F.span * 0.6 * F.k, E.R * 0.8),
    wide = Math.min(F.width * F.kc, 3),
    v = [];
  for (let b = 0; b < 10; b++)
    for (let a = 0; a < 16; a++) {
      const u = (az + (a / 15 - 0.5) * wide) / (Math.PI * 2),
        x = ((Math.floor(u * E.cw) % E.cw) + E.cw) % E.cw;
      const y = clamp(Math.floor(((((b + 0.5) / 10) * deep) / E.R) * E.ch), 0, E.ch - 1);
      v.push(E.coarse[y * E.cw + x]);
    }
  v.sort((a, b) => a - b);
  const R = E.hi - E.lo;
  const lo = clamp(mix(E.lo, v[16], 0.7), E.lo, E.lo + 0.5 * R),
    hi = Math.max(mix(E.hi, v[150], 0.7), lo + 0.4 * R);
  return [lo, hi];
}
/*                                                                                         */
export function satinRange(E, rays) {
  const v = [];
  for (const r of rays) {
    const dep = E.R - Math.acos(clamp(-dot(r, E.up), -1, 1)),
      az = Math.atan2(dot(r, E.ez), dot(r, E.ex));
    const dd = clamp(Math.max(dep, 0) + 0.1 * E.R + Math.max(-dep, 0) * 0.5, 0, E.R * 0.95);
    const u = az / (Math.PI * 2),
      x = ((Math.floor(u * E.cw) % E.cw) + E.cw) % E.cw,
      y = clamp(Math.floor((dd / E.R) * E.ch), 0, E.ch - 1);
    v.push(E.coarse[y * E.cw + x]);
  }
  if (v.length < 10) return [lum(E.mean), E.hi - E.lo];
  v.sort((a, b) => a - b);
  const m = v.reduce((a, b) => a + b, 0) / v.length,
    G = E.hi - E.lo;
  return [m, clamp((v[Math.floor(v.length * 0.92)] - v[Math.floor(v.length * 0.08)]) * 1.2, 0.35 * G, G)];
}
export const l1run = (a) => earthMap(a[0], a[1], a[2]);
