import { clamp, sat, ss, vn } from '../snoise.js';

export const CS = 6;

function boxBlur(a, w, h, r) {
  const b = new Float32Array(w * h),
    o = new Float32Array(w * h),
    k = 1 / (2 * r + 1);
  for (let j = 0; j < h; j++) {
    const row = j * w;
    let s = 0;
    for (let i = -r; i <= r; i++) s += a[row + clamp(i, 0, w - 1)];
    for (let i = 0; i < w; i++) {
      b[row + i] = s * k;
      s += a[row + Math.min(w - 1, i + r + 1)] - a[row + Math.max(0, i - r)];
    }
  }
  for (let i = 0; i < w; i++) {
    let s = 0;
    for (let j = -r; j <= r; j++) s += b[clamp(j, 0, h - 1) * w + i];
    for (let j = 0; j < h; j++) {
      o[j * w + i] = s * k;
      s += b[Math.min(h - 1, j + r + 1) * w + i] - b[Math.max(0, j - r) * w + i];
    }
  }
  return o;
}

export function canopyField(trees, casters, sun, groundAt) {
  const hl = Math.hypot(sun[0], sun[2]) || 1,
    dx = sun[0] / hl,
    dz = sun[2] / hl,
    rise = sun[1] / hl;
  let u0 = 1e9,
    u1 = -1e9,
    v0 = 1e9,
    v1 = -1e9;
  for (const t of trees) {
    const u = t.x * dx + t.z * dz,
      v = t.z * dx - t.x * dz;
    if (u < u0) u0 = u;
    if (u > u1) u1 = u;
    if (v < v0) v0 = v;
    if (v > v1) v1 = v;
  }
  u0 -= 60;
  v0 -= 60;
  u1 += 160;
  v1 += 60;
  const C = Math.max(5, Math.sqrt(((u1 - u0) * (v1 - v0)) / 1.6e6));
  const W = Math.ceil((u1 - u0) / C) + 1,
    H = Math.ceil((v1 - v0) / C) + 1,
    N = W * H;
  const top = new Float32Array(N).fill(-1e4),
    den = new Float32Array(N),
    gsum = new Float32Array(N),
    hsum = new Float32Array(N),
    cnt = new Float32Array(N);
  const cellOf = (x, z) => {
    const i = ((x * dx + z * dz - u0) / C) | 0,
      j = ((z * dx - x * dz - v0) / C) | 0;
    return i < 2 || j < 2 || i >= W - 2 || j >= H - 2 ? -1 : j * W + i;
  };
  for (const t of casters) {
    if (!(t.height > 3) || t.species === 'log' || t.species === 'snag' || t.scrub) continue;
    const k = cellOf(t.x, t.z);
    if (k < 0) continue;
    const r = Math.min(t.radius || t.height * 0.15, t.height * 0.2),
      h = t.y + t.height * 0.92;
    const wgt = Math.min(2.5, (3.14 * r * r) / (C * C)) * (t.species === 'larch' ? 0.8 : 1);
    if (h > top[k]) top[k] = h;
    den[k] += wgt;
    gsum[k] += t.y;
    hsum[k] += t.height;
    cnt[k]++;
    const lo = h - t.height * 0.35;
    if (lo > top[k + 1]) top[k + 1] = lo;
    if (lo > top[k - 1]) top[k - 1] = lo;
    if (lo > top[k + W]) top[k + W] = lo;
    if (lo > top[k - W]) top[k - W] = lo;
  }
  const sh = new Float32Array(N).fill(-1e4),
    drop = C * rise,
    leak = C * 0.06;
  for (let j = 1; j < H - 1; j++) {
    let s = -1e4;
    const row = j * W;
    for (let i = W - 2; i >= 1; i--) {
      const k = row + i;
      sh[k] = s;
      const src = Math.max(top[k], Math.max(top[k + W], top[k - W]) - 4);
      s = Math.max(s - drop - leak, src - drop);
    }
  }
  const r1 = Math.max(1, Math.round(14 / C)),
    r2 = Math.max(2, Math.round(45 / C));
  const dS = boxBlur(den, W, H, r1),
    cS = boxBlur(cnt, W, H, r1),
    gS = boxBlur(gsum, W, H, r1),
    hS = boxBlur(hsum, W, H, r1);
  const cB = boxBlur(cnt, W, H, r2),
    gB = boxBlur(gsum, W, H, r2),
    hB = boxBlur(hsum, W, H, r2);
  const surf = (k, wide) => {
    const c = wide ? cB[k] : cS[k];
    return c > 1e-4 ? ((wide ? gB[k] : gS[k]) + 0.85 * (wide ? hB[k] : hS[k])) / c : NaN;
  };
  const gnd = (k) => (cB[k] > 1e-4 ? gB[k] / cB[k] : NaN);
  const out = new Float32Array(trees.length * CS);
  const e = Math.max(2, Math.round(30 / C));
  let msum = 0,
    mn = 0;
  for (let n = 0; n < trees.length; n++) {
    const t = trees[n],
      o = n * CS,
      k = cellOf(t.x, t.z);
    if (k < 0) {
      out.set([0.35, 0, 1, 1, 0.5, 0], o);
      continue;
    }
    const i = k % W,
      j = (k / W) | 0;
    const ks = Math.min(W - 2, i + 1) + j * W;
    const s =
      0.6 * Math.max(sh[ks], t.y - 5) + 0.2 * Math.max(sh[ks + W], t.y - 5) + 0.2 * Math.max(sh[ks - W], t.y - 5);
    const shade = clamp((s - t.y) / t.height, 0, 1);
    const dens = 1 - Math.exp(-dS[k] * 1.6);
    const local = surf(k, false),
      tp = t.y + t.height * 0.85;
    const expo = Number.isFinite(local) ? clamp((tp - local) / 7, -1, 1) : 0.5;
    const g0 = gnd(k) + (0.8 * hB[k]) / Math.max(cB[k], 1e-6);
    const at = (a, b) => {
      const q = clamp(j + b, 0, H - 1) * W + clamp(i + a, 0, W - 1);
      const g = gnd(q);
      return Number.isFinite(g) ? g + (0.8 * hB[q]) / cB[q] : g0;
    };
    const gu = (at(e, 0) - at(-e, 0)) / (2 * e * C),
      gv = (at(0, e) - at(0, -e)) / (2 * e * C);
    const nl = 1 / Math.sqrt(1 + gu * gu + gv * gv);
    const inc = (-gu * hl + sun[1]) * nl;
    out[o] = shade;
    out[o + 1] = expo;
    out[o + 2] = inc;
    out[o + 4] = dens;
    msum += inc;
    mn++;
    const broad = surf(k, true);
    const hollow = Number.isFinite(broad) ? clamp((tp - broad) / 25, -1, 1) : 0;
    out[o + 3] = clamp(0.75 + 0.3 * hollow + 0.25 * expo + 0.25 * (1 - dens), 0.3, 1.3);
    out[o + 5] = clamp(vn(t.x / 160, t.z / 160, 4711) * 0.9 + vn(t.x / 55, t.z / 55, 4712) * 0.5, -1, 1);
  }
  const mean = mn ? msum / mn : sun[1];
  for (let n = 0; n < trees.length; n++) out[n * CS + 2] = clamp((out[n * CS + 2] - mean) / 0.25, -1, 1);
  return out;
}
