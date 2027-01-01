//
//
import { rng } from './math.js';

export const TILE_N = 1024,
  TILE_LAYERS = 4;

class Field {
  constructor(n, seed) {
    this.n = n;
    this.r = rng(seed);
    this.h = new Float32Array(n * n).fill(0.3);
    this.t = new Float32Array(n * n).fill(0.5);
    this.m = new Float32Array(n * n);
    this.e = new Float32Array(n * n);
  }
  rect(x, y, w, h, z, tone, m = 0, bev = 1.5, mode = 0) {
    const n = this.n;
    x = Math.round(x);
    y = Math.round(y);
    w = Math.round(w);
    h = Math.round(h);
    if (w < 1 || h < 1) return;
    const H = this.h,
      T = this.t,
      Mm = this.m,
      M = n - 1;
    for (let j = 0; j < h; j++) {
      const row = ((y + j) & M) * n,
        dj = Math.min(j, h - 1 - j);
      for (let i = 0; i < w; i++) {
        const o = row + ((x + i) & M);
        const d = Math.min(i, w - 1 - i, dj) + 0.5;
        const v = bev > 0 && d < bev ? z - (bev - d) * 0.012 : z;
        H[o] = mode === 1 ? H[o] + v : mode === 2 ? Math.max(H[o], v) : v;
        T[o] = tone;
        Mm[o] = m;
      }
    }
  }
  cylH(x, y, len, rad, z, tone, m, vertical) {
    //
    const n = this.n;
    len = Math.round(len);
    const R = Math.ceil(rad);
    for (let i = 0; i < len; i++)
      for (let j = -R; j <= R; j++) {
        const q = j / rad;
        if (Math.abs(q) >= 1) continue;
        const v = z + Math.sqrt(1 - q * q) * rad * 0.02;
        const px = Math.round(vertical ? x + j : x + i) & (n - 1),
          py = Math.round(vertical ? y + i : y + j) & (n - 1),
          o = py * n + px;
        if (v > this.h[o]) {
          this.h[o] = v;
          this.t[o] = tone;
          this.m[o] = m;
        }
      }
  }
  disc(x, y, rad, z, tone, m, dome = 1) {
    const n = this.n,
      R = Math.ceil(rad);
    for (let j = -R; j <= R; j++)
      for (let i = -R; i <= R; i++) {
        const q = (i * i + j * j) / (rad * rad);
        if (q >= 1) continue;
        const o = ((Math.round(y) + j) & (n - 1)) * n + ((Math.round(x) + i) & (n - 1));
        this.h[o] = z + Math.sqrt(1 - q) * rad * 0.015 * dome;
        this.t[o] = tone;
        this.m[o] = m;
      }
  }
  glow(x, y, w, h, v) {
    const n = this.n;
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) this.e[((Math.round(y) + j) & (n - 1)) * n + ((Math.round(x) + i) & (n - 1))] = v;
  }
  split(x, y, w, h, min, out, bias = 1) {
    if (
      (w < min * 2 && h * bias < min * 2) ||
      Math.max(w, h * bias) < min * 2 ||
      (Math.max(w, h) < min * 5 && this.r() < 0.12)
    ) {
      out.push([x, y, w, h]);
      return out;
    }
    const f = Math.round(this.r.range(0.3, 0.7) * 8) / 8;
    if (w > h * bias) {
      const a = Math.round(w * f);
      this.split(x, y, a, h, min, out, bias);
      this.split(x + a, y, w - a, h, min, out, bias);
    } else {
      const a = Math.round(h * f);
      this.split(x, y, w, a, min, out, bias);
      this.split(x, y + a, w, h - a, min, out, bias);
    }
    return out;
  }
}

function vents(F, x, y, w, h, z) {
  F.rect(x, y, w, h, z, 0.3, 0.5, 1);
  const hz = w > h,
    L = hz ? w : h;
  for (let i = 3; i < L - 4; i += 5)
    hz
      ? F.rect(x + i, y + 3, 2.5, h - 6, z + 0.05, 0.5, 0.5, 0.5)
      : F.rect(x + 3, y + i, w - 6, 2.5, z + 0.05, 0.5, 0.5, 0.5);
}
function pipes(F, x, y, w, h, z) {
  const r = F.r;
  F.rect(x, y, w, h, z, 0.25, 0.5, 1);
  const hz = w >= h;
  const S = hz ? h : w,
    L = hz ? w : h;
  let o = 3;
  while (o < S - 6) {
    const rad = Math.min(r.range(2, 6), (S - o - 2) / 2);
    if (rad < 1.5) break;
    const tone = r.range(0.35, 0.7);
    hz
      ? F.cylH(x + 1, y + o + rad, L - 2, rad, z + 0.03, tone, 1, false)
      : F.cylH(x + o + rad, y + 1, L - 2, rad, z + 0.03, tone, 1, true);
    o += rad * 2 + r.range(1.5, 4);
  }
  for (let i = 10; i < L - 6; i += 32)
    hz
      ? F.rect(x + i, y + 1, 4, h - 2, z + 0.14, 0.35, 0.5, 0.5, 2)
      : F.rect(x + 1, y + i, w - 2, 4, z + 0.14, 0.35, 0.5, 0.5, 2);
}
function machinery(F, x, y, w, h, z, depth = 0.3) {
  const r = F.r;
  F.rect(x, y, w, h, z, 0.28, 0.5, 1);
  for (const [a, b, c, d] of F.split(x + 2, y + 2, w - 4, h - 4, 7, [])) {
    const t = r();
    if (t < 0.12) continue;
    const hh = z + 0.05 + depth * r() * r() * 1.6;
    const tone = r.range(0.3, 0.68),
      m = r.chance(0.5) ? 1 : 0;
    if (t < 0.25) {
      if (c > d) F.cylH(a + 1, b + d / 2, c - 2, d / 2 - 1, hh - 0.05, tone, 1, false);
      else F.cylH(a + c / 2, b + 1, d - 2, c / 2 - 1, hh - 0.05, tone, 1, true);
    } else if (t < 0.33) F.disc(a + c / 2, b + d / 2, Math.min(c, d) / 2 - 1, hh, tone, 1);
    else if (t < 0.5 && c > 14 && d > 14) {
      F.rect(a + 1, b + 1, c - 2, d - 2, hh, tone, m, 1);
      for (let i = 3; i < c - 3; i += 4) F.rect(a + i, b + 3, 2, d - 6, hh + 0.04, tone * 0.8, m, 0);
    } else {
      F.rect(a + 1, b + 1, c - 2, d - 2, hh, tone, m, 1.5);
      if (c > 12 && d > 12) F.rect(a + 4, b + 4, c * 0.5, d - 8, hh + 0.05, tone * 0.85, m, 1);
    }
  }
}
function bolts(F, x, y, w, h, z) {
  if (w < 20 || h < 20) return;
  for (let i = 4; i < w - 3; i += 8) {
    F.rect(x + i, y + 3, 2, 2, z + 0.02, 0.4, 1, 0);
    F.rect(x + i, y + h - 5, 2, 2, z + 0.02, 0.4, 1, 0);
  }
}
function plate(F, x, y, w, h, z, amp = 0.08) {
  const r = F.r;
  const tone = 0.5 + r.range(-amp, amp) * (r.chance(0.08) ? 2 : 1);
  const zz = z + r.range(0, 0.04);
  F.rect(x + 1, y + 1, w - 2, h - 2, zz, tone, 0, 1.5);
  const t = r();
  if (t < 0.15 && w > 30 && h > 24) {
    F.rect(x + w * 0.2, y + h * 0.25, w * 0.35, h * 0.5, zz - 0.03, tone * 0.85, 0, 0);
    F.rect(x + w * 0.2 + 1, y + h * 0.25 + 1, w * 0.35 - 2, h * 0.5 - 2, zz + 0.01, tone, 0, 1);
  } else if (t < 0.27) bolts(F, x, y, w, h, zz);
  else if (t < 0.31 && w > 40 && h > 30) vents(F, x + w * 0.5, y + h * 0.3, w * 0.3, h * 0.4, zz - 0.08);
  else if (t < 0.42 && w > 30 && h > 40)
    for (let i = 8; i < h - 8; i += 10) F.rect(x + 6, y + i, w - 12, 3, zz + 0.04, tone, 0, 1);
}

function layer(i) {
  const n = TILE_N,
    F = new Field(n, 100 + i * 7),
    r = F.r;
  if (i === 0) {
    //
    F.h.fill(0.2);
    F.t.fill(0.2);
    let y = 0;
    const rows = [128, 96, 160, 64, 192, 128, 112, 144];
    rows.forEach((rh, ri) => {
      if (ri === 3) {
        pipes(F, 0, y + 6, n, rh - 12, 0.12);
        F.rect(0, y, n, 6, 0.38, 0.45);
        F.rect(0, y + rh - 6, n, 6, 0.38, 0.45);
      } else
        for (const c of F.split(0, y, n, rh, 40, [], 1.8)) {
          if (r() < 0.05) machinery(F, c[0] + 3, c[1] + 3, c[2] - 6, c[3] - 6, 0.15);
          else plate(F, ...c, 0.3);
        }
      y += rh;
    });
  } else if (i === 1) {
    //
    F.h.fill(0.1);
    F.t.fill(0.25);
    let y = 0;
    for (const rh of [256, 64, 320, 96, 288]) {
      if (rh < 100) pipes(F, 0, y, n, rh, 0.1);
      else
        for (const c of F.split(0, y, n, rh, 48, [])) {
          const t = r();
          if (t < 0.5) machinery(F, c[0] + 2, c[1] + 2, c[2] - 4, c[3] - 4, 0.1, 0.45);
          else if (t < 0.65) pipes(F, c[0] + 2, c[1] + 2, c[2] - 4, c[3] - 4, 0.1);
          else if (t < 0.78) vents(F, c[0] + 2, c[1] + 2, c[2] - 4, c[3] - 4, 0.2);
          else {
            plate(F, ...c, 0.5, 0.15);
          }
        }
      y += rh;
    }
  } else if (i === 2) {
    //
    F.h.fill(0.12);
    F.t.fill(0.25);
    const cols = [256, 192, 320, 256];
    let x = 0;
    for (const cw of cols) {
      for (const c of F.split(x + 8, 0, cw - 8, n, 44, [], 1.3)) {
        const t = r();
        if (t < 0.42) plate(F, ...c, 0.35 + r() * 0.15, 0.13);
        else if (t < 0.72) machinery(F, c[0] + 3, c[1] + 3, c[2] - 6, c[3] - 6, 0.12, 0.4);
        else if (t < 0.84) pipes(F, c[0] + 2, c[1] + 2, c[2] - 4, c[3] - 4, 0.12);
        else if (t < 0.93) vents(F, c[0] + 4, c[1] + 4, c[2] - 8, c[3] - 8, 0.25);
        else {
          F.rect(c[0] + 2, c[1] + 2, c[2] - 4, c[3] - 4, 0.55, 0.55, 0, 3);
          for (let a = 10; a < c[2] - 12; a += 9)
            if (r() < 0.7) {
              F.rect(c[0] + a, c[1] + c[3] / 2 - 2, 5, 4, 0.5, 0.1, 0, 0);
              F.glow(c[0] + a, c[1] + c[3] / 2 - 2, 5, 4, r.range(0.5, 1));
            }
        }
      }
      F.rect(x, 0, 8, n, 0.6, 0.42, 0.5, 2);
      x += cw;
    }
  } else {
    //
    F.h.fill(0.3);
    for (const c of F.split(0, 0, n, n, 24, [], 1.5)) {
      const t = r();
      if (t < 0.6) plate(F, ...c, 0.3);
      else if (t < 0.75) vents(F, c[0] + 3, c[1] + 3, c[2] - 6, c[3] - 6, 0.22);
      else if (t < 0.88) (bolts(F, ...c, 0.3), F.rect(c[0] + 10, c[1] + 10, c[2] - 20, c[3] - 20, 0.36, 0.52, 0, 2));
      else machinery(F, ...c, 0.2, 0.15);
    }
  }
  return F;
}

const SCRATCH = {};
function blur(src, n, rad, out) {
  const tmp = (SCRATCH.tmp ||= new Float32Array(n * n)),
    acc = (SCRATCH.acc ||= new Float64Array(n)),
    inv = 1 / (2 * rad + 1),
    M = n - 1;
  for (let pass = 0; pass < 2; pass++) {
    const s = pass ? out : src;
    for (let y = 0; y < n; y++) {
      const r = y * n;
      let a = 0;
      for (let i = -rad; i <= rad; i++) a += s[r + (i & M)];
      for (let x = 0; x < n; x++) {
        tmp[r + x] = a * inv;
        a += s[r + ((x + rad + 1) & M)] - s[r + ((x - rad) & M)];
      }
    }
    //
    acc.fill(0);
    for (let i = -rad; i <= rad; i++) {
      const r = (i & M) * n;
      for (let x = 0; x < n; x++) acc[x] += tmp[r + x];
    }
    for (let y = 0; y < n; y++) {
      const r = y * n,
        add = ((y + rad + 1) & M) * n,
        sub = ((y - rad) & M) * n;
      for (let x = 0; x < n; x++) {
        const a = acc[x];
        out[r + x] = a * inv;
        acc[x] = a + (tmp[add + x] - tmp[sub + x]);
      }
    }
  }
  return out;
}
const q = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
function chain(cur, s) {
  const L = [cur];
  while (s > 1) {
    const h = s >> 1,
      nx = new Uint8Array(h * h * 4),
      st = s * 4;
    let o = 0;
    for (let y = 0; y < h; y++)
      for (let x = 0, i = y * 2 * st; x < h; x++, i += 8, o += 4)
        for (let c = 0; c < 4; c++) {
          const k = i + c;
          nx[o + c] = (cur[k] + cur[k + 4] + cur[k + st] + cur[k + st + 4] + 2) >> 2;
        }
    L.push((cur = nx));
    s = h;
  }
  return L;
}
//
export function tileLayer(l) {
  const n = TILE_N,
    F = layer(l),
    b1 = blur(F.h, n, 4, (SCRATCH.b1 ||= new Float32Array(n * n))),
    b2 = blur(F.h, n, 16, (SCRATCH.b2 ||= new Float32Array(n * n))),
    H = F.h,
    M = n - 1,
    TT = F.t,
    MM = F.m,
    EE = F.e;
  const a = new Uint8Array(n * n * 4),
    b = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    const r = y * n,
      ru = ((y - 1) & M) * n,
      rd = ((y + 1) & M) * n;
    for (let x = 0; x < n; x++) {
      const o = r + x,
        h0 = H[o],
        k = o * 4;
      const dx = (H[r + ((x + 1) & M)] - H[r + ((x - 1) & M)]) * 22,
        dy = (H[rd + x] - H[ru + x]) * 22;
      const il = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const ao = 1 - Math.min(0.85, Math.max(0, b1[o] - h0) * 5 + Math.max(0, b2[o] - h0) * 3);
      a[k] = q(0.5 - dx * il * 0.5);
      a[k + 1] = q(0.5 - dy * il * 0.5);
      a[k + 2] = q(h0);
      a[k + 3] = q(ao);
      b[k] = q(TT[o]);
      b[k + 1] = q(MM[o]);
      b[k + 2] = q(EE[o]);
      b[k + 3] = 255;
    }
  }
  return [chain(a, n), chain(b, n)];
}

//
let early = null;
export function startTiles() {
  if (early) return early.job;
  if (typeof Worker === 'undefined') return Promise.resolve();
  const W = [],
    me = (early = {});
  const run = (ids) =>
    new Promise((ok, no) => {
      const w = new Worker(new URL('./tiles_worker.js', import.meta.url), { type: 'module' });
      W.push(w);
      w.onmessage = (e) => ok(ids.map((l, i) => [l, e.data[i]]));
      w.onerror = w.onmessageerror = (e) => {
        e.preventDefault?.();
        no(e);
      };
      w.postMessage(ids);
    });
  me.job = Promise.all([run([0, 2]), run([1, 3])])
    .then(
      (r) => {
        me.layers = [];
        for (const [l, c] of r.flat()) me.layers[l] = c;
      },
      () => {},
    )
    .finally(() => W.forEach((w) => w.terminate()));
  return me.job;
}

export function bakeTiles(device) {
  const n = TILE_N,
    levels = 11,
    done = early?.layers;
  early = null;
  const mk = () =>
    device.createTexture({
      size: [n, n, TILE_LAYERS],
      format: 'rgba8unorm',
      mipLevelCount: levels,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
  const A = mk(),
    B = mk();
  const up = (tex, L, l) =>
    L.forEach((cur, m) => {
      const s = n >> m;
      device.queue.writeTexture({ texture: tex, mipLevel: m, origin: [0, 0, l] }, cur, { bytesPerRow: s * 4 }, [
        s,
        s,
        1,
      ]);
    });
  for (let l = 0; l < TILE_LAYERS; l++) {
    const [a, b] = done ? done[l] : tileLayer(l);
    up(A, a, l);
    up(B, b, l);
  }
  for (const k in SCRATCH) delete SCRATCH[k];
  return [A, B];
}
