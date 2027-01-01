//
//
import { clamp, sat, ss, mix, smooth1, vnoise, rng, blur } from './util.js';
import { keepBanks } from './cascade.js';

const fin = Number.isFinite;

//
export function readRiver(L, T) {
  let R = (T && (T.river?.points || T.riverPath)) || L.RIVER;
  if (R && !Array.isArray(R) && !ArrayBuffer.isView(R)) R = R.points || R.path || R.samples || R.rows || [];
  const out = [];
  for (const r of R || []) {
    let x, y, z, w;
    if (r && r.length >= 3) {
      [x, y, z, w] = r;
      w = w ?? 6;
    } else if (r) {
      const p = r.pos || r.p || [r.x, r.y, r.z];
      [x, y, z] = p;
      w = r.halfWidth ?? r.hw ?? (r.width ? r.width / 2 : (r.w ?? 6));
    } else continue;
    if (!fin(x + y + z)) continue;
    if (out.length) {
      const q = out[out.length - 1];
      if (Math.hypot(q[0] - x, q[2] - z) < 0.05) continue;
    }
    out.push([x, y, z, fin(w) && w > 0 ? clamp(w, 1.5, 40) : 6]);
  }
  if (out.length > 1 && out[out.length - 1][1] > out[0][1]) out.reverse(); //
  return out;
}

function probe(T) {
  const hasS = typeof T.surfaceAt === 'function';
  const raw = (x, z) => T.heightAt(x, z);
  const top = (x, z, y0) => {
    const h = raw(x, z);
    if (!hasS) return h;
    let s = T.surfaceAt(x, z);
    if (s && typeof s === 'object') s = s.y ?? s.h ?? h;
    if (!fin(s) || s < h) return h;
    //
    return s - h > 6 && h < y0 ? h : s;
  };
  const water = (x, z) => {
    if (typeof T.waterAt !== 'function') return null;
    const w = T.waterAt(x, z);
    if (w == null) return null;
    if (typeof w === 'number') return fin(w) && w > -1e8 ? { y: w, depth: w - raw(x, z) } : null;
    return fin(w.y) && w.y > -1e8 ? w : null;
  };
  const grids = (T.grids || []).filter((g) => g && g.albedo && g.n);
  const albedo = (x, z, o) => {
    const m = Math.max(Math.abs(x), Math.abs(z));
    const g = grids.find((g) => m < g.half * 0.97) || grids[grids.length - 1];
    if (!g) {
      o[0] = o[1] = o[2] = 0.12;
      return o;
    }
    const i = clamp(Math.floor(((x + g.half) / (2 * g.half)) * g.n), 0, g.n - 1),
      j = clamp(Math.floor(((z + g.half) / (2 * g.half)) * g.n), 0, g.n - 1),
      k = (j * g.n + i) * 4;
    for (let c = 0; c < 3; c++) o[c] = Math.pow(g.albedo[k + c] / 255, 2.2);
    return o;
  };
  return { raw, top, water, albedo };
}

export function mapFrame(fr, dx, i, j, W) {
  //
  const o = clamp(j, 0, fr.length / 4 - 1) * 4,
    a = (i + 0.5) * dx - W / 2;
  return [fr[o] + fr[o + 3] * a, fr[o + 1] - fr[o + 2] * a];
}

export function sampleChannel(T, L, opts = {}) {
  const R = readRiver(L, T);
  if (R.length < 2 || !T || typeof T.heightAt !== 'function') return null;
  const P = probe(T);
  const seed = opts.seed || 1;
  //
  const S = [0];
  for (let i = 1; i < R.length; i++) S.push(S[i - 1] + Math.hypot(R[i][0] - R[i - 1][0], R[i][2] - R[i - 1][2]));
  const total = S[S.length - 1];
  const guide = (s, c) => {
    if (s <= 0 || s >= total) {
      const e = s <= 0 ? 0 : R.length - 1,
        f = s <= 0 ? Math.min(R.length - 1, 2) : Math.max(0, R.length - 3),
        d = Math.abs(S[f] - S[e]) || 1,
        ex = Math.abs(s - S[e]);
      if (c === 3) return R[e][3];
      return R[e][c] + ((R[e][c] - R[f][c]) / d) * ex * (c === 1 ? 0.5 : 1);
    }
    let a = 0,
      b = S.length - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (S[m] <= s) a = m;
      else b = m;
    }
    return mix(R[a][c], R[b][c], (s - S[a]) / (S[b] - S[a]));
  };
  //
  const sp = L.SPANS?.[0],
    mid = sp && L.trackPos ? L.trackPos((sp.s0 + sp.s1) / 2) : [0, 0, 0];
  let sMid = total / 2,
    bd = 1e18;
  for (let s = 0; s <= total; s += 2) {
    const d = Math.hypot(guide(s, 0) - mid[0], guide(s, 2) - mid[2]);
    if (d < bd) {
      bd = d;
      sMid = s;
    }
  }
  //
  const SV = 4,
    sA = Math.max(sMid - (opts.up ?? 330), -(opts.ext || 300)),
    sB = Math.min(sMid + (opts.down ?? 220), total + (opts.ext || 300));
  const sv = [];
  const dirAt = (s) => {
    const e = 10,
      x = guide(s + e, 0) - guide(s - e, 0),
      z = guide(s + e, 2) - guide(s - e, 2),
      l = Math.hypot(x, z) || 1;
    return [x / l, z / l];
  };
  let anyWater = false;
  for (let s = sA; s <= sB; s += SV) {
    const gx = guide(s, 0),
      gz = guide(s, 2),
      gy = guide(s, 1),
      hw = guide(s, 3),
      [fx, fz] = dirAt(s),
      ax = fz,
      az = -fx;
    const reach = Math.min(60, hw * 2.5 + 12),
      st = 1;
    //
    let a0 = null;
    for (let d = 0; d <= reach && a0 === null; d += 1.5)
      for (const sg of d ? [1, -1] : [1]) {
        const a = d * sg,
          w = P.water(gx + ax * a, gz + az * a);
        if (w) {
          a0 = a;
          break;
        }
      }
    if (a0 === null) {
      sv.push({ s, gx, gz, gy, hw, fx, fz, ok: false });
      continue;
    }
    anyWater = true;
    const walk = (dir) => {
      let last = a0;
      for (let a = a0 + dir * st; Math.abs(a) <= reach && (a - last) * dir <= 7; a += dir * st)
        if (P.water(gx + ax * a, gz + az * a)) last = a;
      return last;
    };
    const lo = walk(-1),
      hi = walk(1);
    const ys = [];
    for (let a = lo; a <= hi; a += st) {
      const w = P.water(gx + ax * a, gz + az * a);
      if (w) ys.push(w.y);
    }
    ys.sort((p, q) => p - q);
    sv.push({
      s,
      gx,
      gz,
      gy,
      hw,
      fx,
      fz,
      ok: true,
      c: (lo + hi) / 2,
      half: (hi - lo) / 2 + 0.5,
      y: ys[ys.length >> 1],
    });
  }
  const fallback = !anyWater;
  if (fallback)
    for (const v of sv) {
      if (v.s < 0 || v.s > total) continue;
      Object.assign(v, { ok: true, c: 0, half: v.hw, y: v.gy });
    }
  //
  let im = clamp(Math.round((sMid - sA) / SV), 0, sv.length - 1);
  const grow = (dir) => {
    let last = im;
    for (let i = im; i >= 0 && i < sv.length && Math.abs(i - last) <= 8; i += dir) if (sv[i].ok) last = i;
    return last;
  };
  let i0 = grow(-1),
    i1 = grow(1);
  if (i1 - i0 < 10) return null;
  const fill = (key) => {
    const o = new Float64Array(sv.length);
    let prev = i0;
    for (let i = 0; i < sv.length; i++) {
      if (i <= i0) {
        o[i] = sv[i0][key];
        continue;
      }
      if (i >= i1) {
        o[i] = sv[i1][key];
        continue;
      }
      if (sv[i].ok) {
        o[i] = sv[i][key];
        prev = i;
        continue;
      }
      let n = i;
      while (!sv[n].ok) n++;
      o[i] = mix(sv[prev][key], sv[n][key], (i - prev) / (n - prev));
    }
    return o;
  };
  const cOff = fill('c'),
    halves = fill('half'),
    ysv = fill('y');
  //
  const cx = smooth1(
      smooth1(
        sv.map((v, i) => v.gx + v.fz * cOff[i]),
        4,
      ),
      4,
    ),
    cz = smooth1(
      smooth1(
        sv.map((v, i) => v.gz - v.fx * cOff[i]),
        4,
      ),
      4,
    );
  const hs = Array.from(halves.slice(i0, i1 + 1)).sort((a, b) => a - b);
  const half = clamp(hs[Math.floor((hs.length - 1) * 0.97)] + 4.5, 7, 36);
  const Ls = (i1 - i0) * SV;
  const dx = clamp(Math.sqrt((Ls * 2 * half) / (opts.cells || 110000)), 0.3, 0.6);
  const NX = Math.ceil((2 * half) / dx / 8) * 8,
    NZ = Math.max(64, Math.floor(Ls / dx / 16) * 16),
    W = NX * dx;
  const at = (arr, i) => {
    const f = clamp(i, 0, sv.length - 1.0001);
    const k = f | 0;
    return arr[k] + (arr[k + 1] - arr[k]) * (f - k);
  };
  const fr = new Float32Array(NZ * 4),
    x0 = new Float64Array(NZ),
    level = new Float64Array(NZ);
  const rawC = [[], []];
  for (let j = 0; j < NZ; j++) {
    const f = i0 + ((j + 0.5) * dx) / SV;
    rawC[0].push(at(cx, f));
    rawC[1].push(at(cz, f));
    x0[j] = -W / 2;
  }
  const dw = Math.round(12 / dx);
  for (let j = 0; j < NZ; j++) {
    const a = Math.max(0, j - dw),
      b = Math.min(NZ - 1, j + dw);
    let fx = rawC[0][b] - rawC[0][a],
      fz = rawC[1][b] - rawC[1][a];
    const l = Math.hypot(fx, fz) || 1;
    fr.set([rawC[0][j], rawC[1][j], fx / l, fz / l], 4 * j);
  }
  const wxy = (i, j) => mapFrame(fr, dx, i, j, W);
  //
  const N = NX * NZ,
    bed = new Float32Array(N),
    wy = new Float32Array(N).fill(NaN),
    wd = new Float32Array(N),
    alb = new Float32Array(N * 3);
  const lo = new Int32Array(NZ),
    hi = new Int32Array(NZ),
    nomDepth = new Float32Array(NZ).fill(1);
  const span = smooth1(halves, 3);
  const t0 = performance.now();
  let stride = 1;
  const col = [0, 0, 0];
  for (let j = 0; j < NZ; j++) {
    const g = at(ysv, i0 + ((j + 0.5) * dx) / SV);
    lo[j] = 1;
    hi[j] = NX - 2;
    const rowY = [];
    if (j === 64 && ((performance.now() - t0) / 64) * NZ > 700) stride = 2;
    const skip = stride > 1 && j % 2 === 1;
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i;
      if (skip) {
        bed[k] = bed[k - NX];
        wy[k] = wy[k - NX];
        wd[k] = wd[k - NX];
        for (let c = 0; c < 3; c++) alb[3 * k + c] = alb[3 * (k - NX) + c];
        continue;
      }
      const [x, z] = wxy(i, j);
      let h = P.top(x, z, g);
      if (!fin(h)) h = g + 10;
      bed[k] = h;
      const w = fallback
        ? Math.abs(i * dx - W / 2) < at(span, i0 + (j * dx) / SV) && h < g
          ? { y: g, depth: g - h }
          : null
        : P.water(x, z);
      if (w && Math.abs(w.y - g) < 15) {
        wy[k] = w.y;
        wd[k] = fin(w.depth) ? w.depth : 0;
        if (rowY.length < 400) rowY.push(w.y);
      }
      P.albedo(x, z, col);
      alb[3 * k] = col[0];
      alb[3 * k + 1] = col[1];
      alb[3 * k + 2] = col[2];
    }
    if (skip) level[j] = level[j - 1];
    else if (rowY.length > 1) {
      rowY.sort((a, b) => a - b);
      level[j] = rowY[Math.floor(rowY.length * 0.5)];
    } else level[j] = NaN;
  }
  if (stride > 1)
    for (let j = 1; j < NZ - 1; j += 2) {
      level[j] = 0.5 * (level[j - 1] + level[j + 1]);
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        bed[k] = 0.5 * (bed[k - NX] + bed[k + NX]);
      }
    }
  //
  {
    let p = -1;
    for (let j = 0; j <= NZ; j++)
      if (j === NZ || !isNaN(level[j])) {
        for (let q = p + 1; q < j; q++)
          level[q] =
            p < 0 ? (j < NZ ? level[j] : ysv[im]) : j === NZ ? level[p] : mix(level[p], level[j], (q - p) / (j - p));
        p = j;
      }
  }
  for (let j = 1; j < NZ; j++) level[j] = Math.min(level[j], level[j - 1]);
  //
  {
    const r = Math.max(1, Math.round(1.2 / dx)),
      s = smooth1(smooth1(level, r), r);
    for (let j = 2 * r; j < NZ - 2 * r; j++) {
      const bend = Math.abs(level[j] - 0.5 * (level[j - 2 * r] + level[j + 2 * r]));
      s[j] = mix(level[j], s[j], ss(0.15, 0.06, bend));
    }
    level.set(s);
  }
  //
  let flat = 0,
    cnt = 0;
  for (let k = 0; k < N; k += 7)
    if (!isNaN(wy[k])) {
      cnt++;
      if (wy[k] - bed[k] < 0.05) flat++;
    }
  const flatBed = cnt > 0 && flat / cnt > 0.6;
  if (flatBed) for (let k = 0; k < N; k++) if (!isNaN(wy[k])) bed[k] = wy[k] - (wd[k] > 0.1 ? wd[k] : 0.8);
  //
  const ra = new Float64Array(NZ).fill(NaN),
    rb = new Float64Array(NZ).fill(NaN);
  for (let j = 0; j < NZ; j++) {
    for (let i = 0; i < NX; i++)
      if (!isNaN(wy[j * NX + i])) {
        if (isNaN(ra[j])) ra[j] = i;
        rb[j] = i;
      }
  }
  {
    const win = Math.round(8 / dx);
    for (let j = 0; j < NZ; j++) {
      let a = NX,
        b = -1;
      for (let q = Math.max(0, j - win); q < Math.min(NZ, j + win); q += 2)
        if (!isNaN(ra[q])) {
          a = Math.min(a, ra[q]);
          b = Math.max(b, rb[q]);
        }
      if (b < 0) {
        a = NX * 0.35;
        b = NX * 0.65;
      }
      lo[j] = clamp(Math.floor(a - 1.5 / dx), 1, NX - 2);
      hi[j] = clamp(Math.ceil(b + 1.5 / dx), 1, NX - 2);
    }
  }
  const banks = keepBanks(bed, opts);
  for (let j = 0; j < NZ; j++)
    for (let i = 0; i < NX; i++)
      if (i < lo[j] - 1 || i > hi[j] + 1) bed[j * NX + i] = Math.max(bed[j * NX + i], level[j] + 3);
  //
  const boulders = [];
  const toCell = (x, z) => {
    let bj = 0,
      b = 1e18;
    for (let j = 0; j < NZ; j += 8) {
      const d = (fr[4 * j] - x) ** 2 + (fr[4 * j + 1] - z) ** 2;
      if (d < b) {
        b = d;
        bj = j;
      }
    }
    for (let j = Math.max(0, bj - 8); j <= Math.min(NZ - 1, bj + 8); j++) {
      const d = (fr[4 * j] - x) ** 2 + (fr[4 * j + 1] - z) ** 2;
      if (d < b) {
        b = d;
        bj = j;
      }
    }
    const ex = x - fr[4 * bj],
      ez = z - fr[4 * bj + 1];
    return [ex * fr[4 * bj + 3] - ez * fr[4 * bj + 2], (bj + 0.5) * dx + ex * fr[4 * bj + 2] + ez * fr[4 * bj + 3]];
  };
  if (Array.isArray(T.boulders))
    for (const b of T.boulders.slice(0, 20000)) {
      if (!b) continue;
      const p = b.pos || b.p || b.center || [b.x, b.y, b.z],
        r = b.r ?? b.radius ?? b.size;
      if (!fin(p[0] + p[1] + p[2] + r) || r < 0.25) continue;
      const [a, s] = toCell(p[0], p[2]);
      if (Math.abs(a) > W / 2 || s < 0 || s >= NZ * dx) continue;
      const j = Math.floor(s / dx),
        ci = Math.floor((a + W / 2) / dx),
        y = level[j];
      if (p[1] - r > y + 3 || p[1] + r < y - 3) continue;
      boulders.push([a, p[1], s, Math.min(r, 5)]);
      if (bed[j * NX + clamp(ci, 0, NX - 1)] > p[1]) continue;
      const rr = Math.min(r, 5) * 0.8,
        n = Math.ceil(rr / dx);
      for (let q = Math.max(0, j - n); q <= Math.min(NZ - 1, j + n); q++)
        for (let i = Math.max(0, ci - n); i <= Math.min(NX - 1, ci + n); i++) {
          const d2 = ((i + 0.5) * dx - W / 2 - a) ** 2 + ((q + 0.5) * dx - s) ** 2;
          if (d2 < rr * rr) bed[q * NX + i] = Math.max(bed[q * NX + i], p[1] + Math.sqrt(rr * rr - d2));
        }
    }
  //
  let hint = null;
  if (typeof T.flowAt === 'function') {
    hint = new Float32Array(NZ * 2);
    for (let j = 0; j < NZ; j += 4) {
      const [x, z] = wxy(NX >> 1, j);
      let f;
      try {
        f = T.flowAt(x, z);
      } catch {
        f = null;
      }
      let vx = 0,
        vz = 0;
      if (f) {
        if (f.length === 3) {
          vx = f[0];
          vz = f[2];
        } else if (f.length >= 2) {
          vx = f[0];
          vz = f[1];
        } else {
          vx = f.x ?? f.vx;
          vz = f.z ?? f.vz;
        }
      }
      if (!fin(vx + vz)) vx = vz = 0;
      for (let q = j; q < Math.min(NZ, j + 4); q++) {
        hint[2 * q] = vx * fr[4 * j + 3] - vz * fr[4 * j + 2];
        hint[2 * q + 1] = vx * fr[4 * j + 2] + vz * fr[4 * j + 3];
      }
    }
  }
  //
  const dl = new Float32Array(N),
    has = new Float32Array(N);
  for (let j = 0; j < NZ; j++)
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i;
      if (!isNaN(wy[k])) {
        has[k] = 1;
        const e = wy[k] - level[j];
        dl[k] = clamp(e, -8, 8);
      }
    }
  //
  {
    const spread = new Float64Array(NZ);
    for (let j = 0; j < NZ; j++) {
      let lo_ = 1e9,
        hi_ = -1e9;
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        if (has[k]) {
          lo_ = Math.min(lo_, wy[k]);
          hi_ = Math.max(hi_, wy[k]);
        }
      }
      spread[j] = hi_ > lo_ ? hi_ - lo_ : 0;
    }
    const ab = new Float32Array(N);
    for (let k = 0; k < N; k++) if (has[k]) ab[k] = wy[k];
    blur(ab, NX, NZ, 1, Math.max(1, Math.round(0.5 / dx)), has, 1);
    const rw = Math.round(6 / dx),
      keepR = smooth1(
        spread.map((v, j) => {
          let m = 0;
          for (let q = Math.max(0, j - rw); q <= Math.min(NZ - 1, j + rw); q += 2) m = Math.max(m, spread[q]);
          return ss(0.06, 0.2, m);
        }),
        rw,
      );
    for (let j = 0; j < NZ; j++) {
      let last = 0,
        first = -1;
      const g = keepR[j];
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        if (has[k] && first < 0) {
          first = i;
          last = ab[k] - level[j];
          for (let q = 0; q < i; q++) dl[j * NX + q] = clamp(last, -12, 12) * g;
        }
        if (has[k]) last = ab[k] - level[j];
        dl[k] = clamp(last, -12, 12) * g;
      }
    }
  }
  const C = {
    dl,
    NX,
    NZ,
    dx,
    Z0: 0,
    W,
    x0,
    level,
    nomDepth,
    lo,
    hi,
    bed,
    boulders,
    fr,
    alb,
    hint,
    flatBed,
    fallback,
    stride,
    mid: sMid - sv[i0].s,
  };
  //
  C.declared = [];
  if (Array.isArray(T.falls))
    for (const f of T.falls.slice(0, 32)) {
      const p = f && (f.lip || f.top),
        q = f && (f.foot || f.bottom);
      if (!p || !q) continue;
      const s0 = toCell(p[0], p[2])[1],
        s1 = toCell(q[0], q[2])[1];
      if (fin(s0 + s1) && s1 > s0 - 2 && s0 > 10 && s1 < NZ * dx - 20)
        C.declared.push([Math.floor(s0 / dx), Math.ceil(s1 / dx), p[1], q[1]]);
    }
  shapeReaches(C, seed, opts);
  if (banks) C.banks = banks;
  if (!fallback) C.far = farReach(P, guide, dirAt, total, sv[i0].s, sv[i0].s + NZ * dx, level[0], level[NZ - 1], opts);
  return C;
}

//
function shapeReaches(C, seed, opts) {
  const { NX, NZ, dx, level, bed } = C,
    c = (m) => Math.max(1, Math.round(m / dx));
  const falls = [];
  const grade = (j, w) => {
    const a = clamp(j - w, 0, NZ - 2),
      b = clamp(j + w, a + 1, NZ - 1);
    return (level[a] - level[b]) / ((b - a) * dx);
  };
  const w2 = c(2.5),
    isF = new Uint8Array(NZ);
  for (let j = 0; j < NZ; j++) {
    const g = grade(j, w2);
    const gu = j > c(30) ? grade(j - c(40), c(20)) : -1,
      gd = j < NZ - c(30) ? grade(j + c(40), c(20)) : -1;
    const around = gu < 0 ? gd : gd < 0 ? gu : Math.min(gu, gd);
    if (
      (g > 0.9 && g > 2.6 * around + 0.1) ||
      g > 1.4 ||
      (g > 0.33 && g > 2.8 * around + 0.08) ||
      C.declared.some(([a, b]) => j >= a && j <= b && g > 0.3)
    )
      isF[j] = 1;
  }
  for (const [p, q, y0, y1] of C.declared)
    if (fin(y0 + y1) && y0 - y1 > 1.5) for (let j = Math.max(0, p - 1); j <= Math.min(NZ - 1, q + 1); j++) isF[j] = 1;
  const lv = (i, j) => {
    j = clamp(j, 0, NZ - 1);
    return level[j] + C.dl[j * NX + i];
  };
  for (let j = 0; j < NZ; j++) {
    if (!isF[j]) continue;
    let e = j,
      k = j;
    while (k < NZ && k - e < c(4)) {
      if (isF[k]) e = k;
      k++;
    }
    let gmax = 0;
    for (let q = j; q <= e; q++) gmax = Math.max(gmax, grade(q, w2));
    let a = j,
      b = e;
    const th = Math.min(0.6, 0.6 * gmax),
      tw = Math.max(1, c(0.8));
    while (a < b && grade(a, tw) < th) a++;
    while (b > a && grade(b, tw) < th) b--;
    a = Math.max(2, a);
    b = Math.min(NZ - 3, Math.max(b, a + 2));
    let D = level[a] - level[b];
    const known = C.declared.some(([p, q]) => p < b + c(5) && q > a - c(5));
    //
    const colDrop = (q, w) => {
      let m = 0;
      for (let i = C.lo[q]; i <= C.hi[q]; i += 2) {
        const j0 = clamp(q - w, 0, NZ - 1),
          j1 = clamp(q + w, 0, NZ - 1);
        if (bed[j1 * NX + i] < lv(i, j1) || bed[j0 * NX + i] < lv(i, j0)) m = Math.max(m, lv(i, j0) - lv(i, j1));
      }
      return m;
    };
    let a2 = a,
      b2 = b;
    const lim = c(9);
    while (a2 > a - lim && a2 > 4 && colDrop(a2 - 1, tw) > 0.5) a2--;
    while (b2 < b + lim && b2 < NZ - 5 && colDrop(b2 + 1, tw) > 0.5) b2++;
    if (known && D < 1.5) {
      a = a2;
      b = b2;
      D = level[a] - level[b];
    }
    if (
      (known ? D > 1.5 : D > 2.5 && (D > 5 || grade(Math.max(0, (a + b) >> 1), c(40)) < 0.22 || gmax > 1.4)) &&
      b > a &&
      b < NZ - 20
    ) {
      let len = (b - a) * dx;
      {
        //
        const runs = [];
        for (let i = C.lo[a]; i <= C.hi[a]; i += 3) {
          const t = lv(i, a2 - c(1.5)),
            s = lv(i, b2 + c(1.5)),
            d = t - s;
          if (d < 1) continue;
          let r0 = -1,
            r1 = -1;
          for (let q = a2 - c(1.5); q <= b2 + c(1.5); q++) {
            const u = (t - lv(i, q)) / d;
            if (r0 < 0 && u > 0.15) r0 = q;
            if (u < 0.85) r1 = q;
          }
          if (r0 >= 0) runs.push((Math.max(1, r1 - r0) * dx) / 0.7);
        }
        runs.sort((x, y) => x - y);
        if (runs.length && b2 - a2 > b - a) len = Math.min(len, runs[runs.length >> 1]);
      }
      const n = len / D > 1.2 && D > 9 ? clamp(Math.round(D / 6), 2, 4) : 1;
      const skew = n === 1 && len / D <= 0.9 && a - a2 + (b2 - b) > c(2.5);
      if (skew) {
        a = Math.min(a, a2 + tw);
        b = Math.max(b, b2 - tw);
      }
      for (let q = 0; q < n; q++) {
        const fa = Math.round(mix(a, b, q / n)),
          fb = Math.round(mix(a, b, (q + 1) / n));
        falls.push({
          a: fa,
          b: fb,
          D: n === 1 ? Math.max(level[fa] - level[fb], D) : level[fa] - level[fb],
          ramp: len / D > 0.9,
        });
      }
    }
    j = Math.max(e, b);
  }
  C.falls = falls;
  const inFall = (j, pad = 3) => falls.some((f) => j > f.a - c(pad) && j < f.b + c(pad + 3));
  //
  let relief = 0,
    n = 0;
  const r3 = c(3);
  for (let j = c(20); j < NZ - c(20); j += 3) {
    if (grade(j, c(15)) < 0.02 || inFall(j, 5)) continue;
    n++;
    relief += Math.abs(level[j] - 0.5 * (level[j - r3] + level[j + r3]));
    let m = 0;
    for (let i = c(4); i < NX - c(4); i += c(2)) {
      const k = j * NX + i;
      if (bed[k] < level[j]) m = Math.max(m, Math.abs(bed[k] - 0.5 * (bed[k - r3 * NX] + bed[k + r3 * NX])));
    }
    relief += m * 0.5;
  }
  C.structure = n ? relief / n : 1;
  const virt = opts.virtual ?? ss(0.2, 0.07, C.structure);
  C.virt = virt;
  const R = rng(seed + 404),
    N = NX * NZ;
  C.stepKick = new Float32Array(N); //
  C.vbed = new Float32Array(N); //
  C.lift = new Float32Array(N);
  if (virt < 0.05) return;
  //
  const crests = [];
  let j = c(12);
  while (j < NZ - c(20)) {
    const g = grade(j, c(12));
    const h = clamp((0.5 + 0.8 * R()) * (0.7 + g * 4), 0.45, 2.0),
      len = Math.round((clamp(h / Math.max(g, 0.01), 7, 24) * (0.7 + 0.8 * R())) / dx);
    if (g < 0.025 || inFall(j) || inFall(j + len)) {
      j += c(3);
      continue;
    }
    crests.push({
      a: j,
      b: j + len,
      skew: (R() - 0.5) * 0.8,
      bow: (R() - 0.5) * 0.08,
      ph: R() * 90,
      gap: (R() - 0.5) * 6,
      gw: 1.2 + 1.6 * R(),
    });
    j += len;
  }
  //
  for (let s = 0; s < crests.length; s++) {
    const st = crests[s],
      next = crests[s + 1] && crests[s + 1].a === st.b ? crests[s + 1] : null,
      len = st.b - st.a,
      D = level[st.a] - level[st.b];
    const face = clamp((2.5 + 1.5 * D) / (len * dx), 0.25, 0.5);
    const amp = virt * Math.min(0.8, 0.5 / Math.max(0.75 * D, 1e-3));
    const warp = (q, x) =>
      q ? clamp(q.skew * x + q.bow * x * x + 1.8 * (vnoise(x / 3.5, q.ph, seed) - 0.5), -3, 3) / dx : 0;
    for (let i = 0; i < NX; i++) {
      const x = (i + 0.5) * dx - C.W / 2,
        A = st.a + warp(st, x),
        B = st.b + warp(next, x);
      const notch = Math.exp(-(((x - st.gap) / st.gw) ** 2));
      const strength =
        virt * clamp(0.5 + D * 0.6, 0.6, 1.3) * (0.45 + 1.2 * ss(0.3, 0.7, vnoise(x / 3, st.ph + 7, seed + 3)));
      for (let q = Math.max(1, Math.ceil(A)); q < Math.min(NZ - 1, B); q++) {
        const u = (q - A) / (B - A),
          prof = u < 1 - face ? (0.2 * u) / (1 - face) : 0.2 + 0.8 * ss(1 - face, 1, u);
        const k = q * NX + i;
        C.lift[k] = D * (u - prof - 0.25 * ss(0, 0.6, u) * ss(1, 0.8, u)) * amp * 1.3;
        C.stepKick[k] = strength * ss(1 - face * 1.1, 1 - face * 0.5, u) * (1 - 0.8 * notch);
        C.vbed[k] = amp * D * 0.25 * ss(0.2, 1 - face, u) * ss(1, 1 - face * 0.6, u) * (1 - notch);
      }
    }
  }
  //
  for (let m = 0; m < (NZ * dx) / 12; m++) {
    const jj = Math.floor(R() * (NZ - 40)) + 20,
      g = grade(jj, c(12));
    let a = -1,
      b = -1;
    for (let i = 0; i < NX; i++)
      if (bed[jj * NX + i] < level[jj] - 0.4) {
        if (a < 0) a = i;
        b = i;
      }
    const u = R(),
      r = 0.7 + 1.3 * R() * R() + 0.4 * ss(0.1, 0.3, g),
      top = -0.15 - 0.35 * R();
    if (g < 0.025 || a < 0 || inFall(jj)) continue;
    const ii = mix(a, b, 0.1 + 0.8 * u),
      nn = c(r * 1.4);
    for (let q = Math.max(0, jj - nn); q <= Math.min(NZ - 1, jj + nn); q++)
      for (let i = Math.max(0, (ii - nn) | 0); i <= Math.min(NX - 1, ii + nn); i++) {
        const d = Math.hypot((i - ii) * dx, (q - jj) * dx * 1.2) / r;
        if (d > 1.3) continue;
        const k = q * NX + i,
          want = level[q] + top - 1.2 * d * d;
        C.vbed[k] = Math.max(C.vbed[k], (want - bed[k]) * virt);
      }
  }
}

//
function farReach(P, guide, dirAt, total, s0, s1, y0, y1, opts) {
  const out = [],
    M = 6;
  const run = (dir, sStart, yStart, len) => {
    const rows = [];
    let prev = yStart,
      miss = 0;
    for (let d = -3; d < len;) {
      const s = sStart + dir * d;
      if (s < 0 || s > total) break;
      const hw = guide(s, 3),
        st = Math.max(8, d / 60, hw * 0.6);
      d += st;
      const gx = guide(s, 0),
        gz = guide(s, 2),
        [fx, fz] = dirAt(s),
        reach = hw + 14,
        step = clamp(hw / 4, 1.5, 4);
      let lo = 1e9,
        hi = -1e9,
        y = NaN;
      for (let a = -reach; a <= reach; a += step) {
        const w = P.water(gx + fz * a, gz - fx * a);
        if (w) {
          lo = Math.min(lo, a);
          hi = Math.max(hi, a);
          if (isNaN(y) || Math.abs(a) < step) y = w.y;
        }
      }
      if (lo > hi) {
        if (++miss > 3) break;
        continue;
      }
      miss = 0;
      y = dir > 0 ? Math.min(y, prev) : Math.max(y, prev);
      prev = y;
      const lift = d < 0 ? -0.08 : d < 10 ? -0.02 : Math.min(2.5, 0.12 + d * 0.0022),
        pad = d < 0 ? -1 : step + d * 0.004;
      const row = [];
      for (let m = 0; m < M; m++) {
        const a = mix(lo - pad, hi + pad, m / (M - 1));
        row.push(gx + fz * a, y + lift, gz - fx * a);
      }
      const a2 = s - 20,
        b2 = s + 20;
      rows.push({ p: row, g: Math.max(0, (guide(a2, 1) - guide(b2, 1)) / 40), c: (lo + hi) / 2, d: s });
    }
    if (rows.length > 3) out.push(dir > 0 ? rows : rows.reverse());
  };
  run(-1, s0, y0, opts.farUp ?? 2200);
  run(1, s1, y1, opts.farDown ?? 600);
  return out;
}
