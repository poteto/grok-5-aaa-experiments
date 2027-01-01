import { grow, SF, K, SPEC, mulberry } from './grow.js';
import { relayCrown } from './midcrown.js';
import { ARCH, layConifer, dressHero, lightArch, archCodes } from '../fir/near/arch.js';
export const EW = 16;
export const NLEV = 5;
const COVER = [0.7, 0.9, 0.9, 0.85, 1, 1];
const DENS = { larch: 3.6, fir: 6.2, spruce: 6.6, pine: 4.7 };
const b8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
export function buildTree(spec, sunEl, opts = {}) {
  const con = spec.arch && spec.species !== 'larch';
  const g = grow(spec, con ? layConifer : null);
  let f = g.out.f;
  const n = g.out.n;
  const R = mulberry(spec.seed + 991);
  const S = SPEC[spec.species] || SPEC.fir;
  const fol = [],
    wd = [];
  for (let i = 0; i < n; i++) (f[i * SF + 8] >= 4 ? wd : fol).push(i);
  if (spec.mid && fol.length >= 40) {
    relayCrown(g, spec, fol, SF, mulberry(spec.seed + 4243));
    let k2 = 0;
    for (const i of wd)
      if (f[i * SF + 1] < g.crownBase || f[i * SF + 1] > g.crownTop) wd[k2++] = i;
      else (g.hid ||= []).push(f[i * SF + 6]);
    wd.length = k2;
  }
  const LS = 24;
  const mk = (cnt) => ({ d: new Float32Array(cnt * LS), tau: new Float32Array(cnt * 8), n: cnt });
  let R0 = 0.5,
    y0 = 1e9,
    y1 = -1e9,
    totalA = 0;
  for (const i of fol) {
    const o = i * SF;
    const L = Math.hypot(f[o + 3], f[o + 4], f[o + 5]);
    const A = L * 2 * f[o + 6] * COVER[f[o + 8]];
    f[o + 13] = A;
    totalA += A;
    const cx = f[o] + f[o + 3] / 2,
      cy = f[o + 1] + f[o + 4] / 2,
      cz = f[o + 2] + f[o + 5] / 2;
    R0 = Math.max(R0, Math.abs(cx) + L / 2, Math.abs(cz) + L / 2);
    y0 = Math.min(y0, cy - L / 2);
    y1 = Math.max(y1, cy + L / 2);
  }
  if (!fol.length) {
    y0 = 0;
    y1 = Math.max(1, g.crownTop);
  }
  if (fol.length) {
    let sr = 0;
    for (const i of fol) {
      const o = i * SF;
      sr += Math.hypot(f[o], f[o + 2]) * f[o + 13];
    }
    const rEff = (sr / totalA) * 1.7,
      side = (g.crownTop - g.crownBase) * rEff * 1.15;
    const want =
      side *
      (spec.mid ? (spec.species === 'larch' ? 0.92 : 0.85) : 1) *
      DENS[spec.species] *
      (opts.dens || 1) *
      (con ? ARCH.densC : 1) *
      (g.fullK || 1) *
      (spec.H < 6 ? 1.36 : 1) *
      (spec.hero != null && spec.species === 'larch' ? 0.945 : 1);
    g.kk = Math.sqrt(want / totalA);
    const kk = Math.min(spec.species === 'pine' ? 1.4 : con ? 2.4 : 1.7, Math.max(0.45, Math.sqrt(want / totalA)));
    totalA = 0;
    for (const i of fol) {
      const o = i * SF;
      f[o + 6] *= kk * kk;
      f[o + 13] *= kk * kk;
      totalA += f[o + 13];
    }
    if (con) {
      g.arch = { isL: false };
      g.archMean = totalA / fol.length;
    } else if (spec.arch && fol.length >= 40) {
      g.archMean = totalA / fol.length;
      const N2 = dressHero(g, spec, fol.slice(), wd);
      fol.length = 0;
      for (const i of N2) fol.push(i);
      f = g.out.f;
      R0 = 0.5;
      y0 = 1e9;
      y1 = -1e9;
      totalA = 0;
      for (const i of fol) {
        const o = i * SF,
          L = Math.hypot(f[o + 3], f[o + 4], f[o + 5]),
          cx = f[o] + f[o + 3] / 2,
          cy = f[o + 1] + f[o + 4] / 2,
          cz = f[o + 2] + f[o + 5] / 2;
        totalA += f[o + 13];
        R0 = Math.max(R0, Math.abs(cx) + L / 2, Math.abs(cz) + L / 2);
        y0 = Math.min(y0, cy - L / 2);
        y1 = Math.max(y1, cy + L / 2);
      }
    }
  }
  const GX = 26,
    GY = 64,
    cs = (2 * R0) / GX,
    ch = Math.max(0.05, (y1 - y0) / GY);
  const grid = new Float32Array(GX * GY * GX);
  const cell = (x, y, z) => {
    const u = (x + R0) / cs,
      v = (y - y0) / ch,
      w = (z + R0) / cs;
    return u >= 0 && v >= 0 && w >= 0 && u < GX && v < GY && w < GX ? ((v | 0) * GX + (w | 0)) * GX + (u | 0) : -1;
  };
  const vol = cs * cs * ch,
    ext = (spec.species === 'larch' ? 0.68 : 0.58) * (opts.ext || 1);
  for (const i of fol) {
    const o = i * SF;
    for (let s = 0; s < 3; s++) {
      const t = 0.2 + 0.3 * s;
      const c = cell(f[o] + f[o + 3] * t, f[o + 1] + f[o + 4] * t, f[o + 2] + f[o + 5] * t);
      if (c >= 0) grid[c] += (f[o + 13] / 3 / vol) * ext;
    }
  }
  for (let j = 0; j < GY; j++) {
    const c = cell(0.01, y0 + (j + 0.5) * ch, 0.01);
    if (c >= 0 && !g.trunks[0].log) grid[c] += ((g.r0 * 2) / (cs * cs)) * 0.8;
  }
  const stepL = Math.max(cs, ch) * 0.9;
  const trace = (x, y, z, dx, dy, dz, skip) => {
    let tau = 0,
      sx = dx * stepL,
      sy = dy * stepL,
      sz = dz * stepL;
    x += dx * skip;
    y += dy * skip;
    z += dz * skip;
    for (let s = 0; s < 40; s++) {
      const u = (x + R0) / cs,
        v = (y - y0) / ch,
        w = (z + R0) / cs;
      if (u >= 0 && v >= 0 && w >= 0 && u < GX && v < GY && w < GX)
        tau += grid[((v | 0) * GX + (w | 0)) * GX + (u | 0)];
      else if (s > 0 || Math.abs(x) > R0 || Math.abs(z) > R0) break;
      x += sx;
      y += sy;
      z += sz;
    }
    return tau * stepL;
  };
  const ce = Math.cos(sunEl),
    se = Math.sin(sunEl);
  const SD = [];
  for (let k = 0; k < 8; k++) SD.push([Math.cos((k / 8) * 6.283185) * ce, se, Math.sin((k / 8) * 6.283185) * ce]);
  const AD = [[0, 1, 0]];
  for (let k = 0; k < 6; k++) {
    const a = k * 1.0472 + 0.3;
    AD.push([Math.cos(a) * 0.8, 0.6, Math.sin(a) * 0.8]);
  }
  for (let k = 0; k < 4; k++) {
    const a = k * 1.5708 + 0.8;
    AD.push([Math.cos(a) * 0.98, -0.2, Math.sin(a) * 0.98]);
  }
  const light = (L, e) => {
    const d = L.d,
      o = e * LS,
      x = d[o],
      y = d[o + 1],
      z = d[o + 2];
    const skip = Math.min(0.25, stepL * 0.5);
    for (let k = 0; k < 8; k++) L.tau[e * 8 + k] = trace(x, y, z, SD[k][0], SD[k][1], SD[k][2], skip);
    let bx = 0,
      by = 0,
      bz = 0,
      sum = 0;
    for (let k = 0; k < AD.length; k++) {
      const q = AD[k],
        w = k === 0 ? 1.5 : k < 7 ? 1 : 0.6,
        t = Math.exp(-trace(x, y, z, q[0], q[1], q[2], skip)) * w;
      sum += t;
      bx += q[0] * t;
      by += q[1] * t;
      bz += q[2] * t;
    }
    const rl = Math.hypot(x, z) || 1;
    bx += (x / rl) * 0.3;
    by += 0.3;
    bz += (z / rl) * 0.3;
    const bl = Math.hypot(bx, by, bz) || 1;
    d[o + 15] = bx / bl;
    d[o + 16] = by / bl;
    d[o + 17] = bz / bl;
    d[o + 18] = sum / 9.9;
  };
  const put = (L, e, i) => {
    const o = i * SF,
      d = L.d,
      q = e * LS,
      kind = f[o + 8];
    for (let c = 0; c < 3; c++) {
      d[q + c] = f[o + c] + f[o + 3 + c] * 0.5;
      d[q + 4 + c] = f[o + 3 + c] * 0.5;
    }
    const Lm = g.limbs[f[o + 9]];
    d[q + 8] = kind;
    d[q + 13] = f[o + 9];
    d[q + 14] = -1;
    d[q + 19] = 1;
    d[q + 12] = Lm.phase / 6.2832;
    if (kind >= 4) {
      d[q + 3] = f[o + 6];
      d[q + 9] = Math.hypot(f[o + 3], f[o + 4], f[o + 5]) * 2 * f[o + 6];
      d[q + 10] = f[o + 10];
      d[q + 11] = f[o + 11];
      d[q + 7] = f[o + 12] - f[o + 11];
    } else {
      d[q + 22] = f[o + 12] - 1;
      d[q + 9] = f[o + 13];
      d[q + 3] = f[o + 6] * COVER[kind];
      d[q + 10] = f[o + 10];
      d[q + 11] = f[o + 11];
      d[q + 7] = f[o + 7];
    }
  };
  const nf = fol.length;
  const lev = [];
  const wth = fol.length ? [0, 0.008, 0.014, 0.03, 1e9] : [0, 0, 0.012, 0.02, 0.035];
  const build = (folL, k) => {
    const ws = wd.filter((i) => f[i * SF + 6] >= wth[k] * ((spec.H / 20) * 0.6 + 0.4));
    return ws;
  };
  const groupRuns = (src, cnt, getLimb, getC, size, sameLimb) => {
    const groups = [];
    let cur = [];
    for (let i = 0; i < cnt; i++) {
      if (cur.length && (cur.length >= size || (sameLimb && getLimb(cur[0]) !== getLimb(i)))) {
        groups.push(cur);
        cur = [];
      }
      cur.push(i);
    }
    if (cur.length) groups.push(cur);
    return groups;
  };
  const merge = (S0, groups, L, gain) => {
    const s = S0.d,
      d = L.d;
    groups.forEach((G, e) => {
      let A = 0,
        cx = 0,
        cy = 0,
        cz = 0;
      for (const i of G) {
        const o = i * LS,
          a = s[o + 9];
        A += a;
        cx += s[o] * a;
        cy += s[o + 1] * a;
        cz += s[o + 2] * a;
      }
      A = A || 1e-6;
      cx /= A;
      cy /= A;
      cz /= A;
      const o0 = G[0] * LS;
      let wv = 0,
        rel = 0,
        ax = 0,
        ay = 0,
        az = 0,
        tone = 0,
        flex = 0,
        bend = 0,
        nx = 0,
        ny = 0,
        nz = 0,
        ao = 0,
        cnt = 0,
        lm = 0,
        wm = 0;
      const q = e * LS;
      if (G.length === 1) {
        d.set(s.subarray(o0, o0 + LS), q);
        L.tau.set(S0.tau.subarray(G[0] * 8, G[0] * 8 + 8), e * 8);
        s[o0 + 14] = e;
        d[q + 14] = -1;
        return;
      }
      for (const i of G) {
        const o = i * LS,
          a = s[o + 9] / A;
        const sg = s[o + 4] * s[o0 + 4] + s[o + 5] * s[o0 + 5] + s[o + 6] * s[o0 + 6] < 0 ? -1 : 1;
        ax += s[o + 4] * a * sg;
        ay += s[o + 5] * a * sg;
        az += s[o + 6] * a * sg;
        lm += Math.hypot(s[o + 4], s[o + 5], s[o + 6]) * a;
        wm += s[o + 3] * a;
        bend += s[o + 7] * a;
        tone += s[o + 10] * a;
        flex += s[o + 11] * a;
        nx += s[o + 15] * a;
        ny += s[o + 16] * a;
        nz += s[o + 17] * a;
        ao += s[o + 18] * a;
        cnt += s[o + 19];
        wv += a * (0.4 + s[o + 20]);
        rel += s[o + 20] * a * (0.4 + s[o + 20]);
        for (let k = 0; k < 8; k++) L.tau[e * 8 + k] += Math.exp(-Math.min(8, S0.tau[i * 8 + k]) * 1.2) * a;
        s[o + 14] = e;
      }
      rel /= wv || 1;
      for (let k = 0; k < 8; k++) L.tau[e * 8 + k] = -Math.log(Math.max(1e-4, L.tau[e * 8 + k])) / 1.2;
      let al = Math.hypot(ax, ay, az);
      if (al < 1e-4) {
        ax = s[o0 + 4];
        ay = s[o0 + 5];
        az = s[o0 + 6];
        al = Math.hypot(ax, ay, az) || 1;
      }
      ax /= al;
      ay /= al;
      az /= al;
      if (spec.species === 'larch') {
        const rl = Math.hypot(cx, cz) || 1,
          w = 1.0;
        const sg = ay > 0 ? -1 : 1;
        ax = ax * sg * w + (cx / rl) * 0.8;
        ay = ay * sg * w * 0.7 - 0.15;
        az = az * sg * w + (cz / rl) * 0.8;
        al = Math.hypot(ax, ay, az) || 1;
        ax /= al;
        ay /= al;
        az /= al;
      }
      let va = 0,
        vp = 0;
      for (const i of G) {
        const o = i * LS,
          a = s[o + 9] / A,
          rx = s[o] - cx,
          ry = s[o + 1] - cy,
          rz = s[o + 2] - cz,
          t = rx * ax + ry * ay + rz * az;
        va += t * t * a;
        vp += (rx * rx + ry * ry + rz * rz - t * t) * a * 0.5;
      }
      let hl = Math.sqrt(lm * lm + 2.2 * va),
        hw = Math.sqrt(wm * wm + 1.6 * vp);
      const target = A * gain;
      let cur = 2 * hl * hw;
      if (cur > target) {
        const k = target / cur;
        hw *= Math.max(0.55, k);
        hl *= Math.min(1, k / 0.55);
      } else {
        const k = Math.sqrt(target / cur);
        hl *= Math.min(1.25, Math.sqrt(k));
        hw = target / (2 * hl);
      }
      const asp = spec.H < 6 ? 0.8 : spec.species === 'larch' ? 0.4 : 0.45;
      if (hw > hl * asp) {
        const r = Math.sqrt(hw / (hl * asp));
        hl *= r;
        hw /= r;
      }
      const nl = Math.hypot(nx, ny, nz) || 1;
      d[q] = cx;
      d[q + 1] = cy;
      d[q + 2] = cz;
      d[q + 3] = hw;
      d[q + 4] = ax * hl;
      d[q + 5] = ay * hl;
      d[q + 6] = az * hl;
      d[q + 7] = bend;
      d[q + 8] = s[o0 + 8];
      d[q + 9] = 2 * hl * hw;
      d[q + 10] = tone * 0.8;
      d[q + 11] = flex;
      d[q + 12] = s[o0 + 12];
      d[q + 13] = s[o0 + 13];
      d[q + 14] = -1;
      d[q + 15] = nx / nl;
      d[q + 16] = ny / nl;
      d[q + 17] = nz / nl;
      d[q + 18] = ao;
      d[q + 19] = cnt;
      d[q + 20] = 0.5 + (rel - 0.5) * 1.25;
    });
  };
  const morton = (L) => {
    const idx = Array.from({ length: L.n }, (_, i) => i),
      key = new Float64Array(L.n),
      d = L.d;
    const X = (v) => {
      v &= 1023;
      v = (v | (v << 16)) & 0x030000ff;
      v = (v | (v << 8)) & 0x0300f00f;
      v = (v | (v << 4)) & 0x030c30c3;
      v = (v | (v << 2)) & 0x09249249;
      return v;
    };
    for (let i = 0; i < L.n; i++) {
      const o = i * LS,
        c = (v) => Math.max(0, Math.min(1023, Math.floor(v)));
      key[i] =
        (X(c((d[o] + 16) * Math.min(60, 900 / (y1 - y0 + 2)) * 0.45)) |
          (X(c((d[o + 1] - y0 + 1) * Math.min(60, 900 / (y1 - y0 + 2)))) << 1) |
          (X(c((d[o + 2] + 16) * Math.min(60, 900 / (y1 - y0 + 2)) * 0.45)) << 2)) >>>
        0;
    }
    return idx.sort((a, b) => key[a] - key[b]);
  };
  const F = [];
  const L0 = mk(nf);
  fol.forEach((i, e) => put(L0, e, i));
  let g1 = groupRuns(L0, nf, (i) => L0.d[i * LS + 13], null, 4, true);
  const tidy = (gs, maxN) => {
    const r = [];
    for (const G of gs) {
      const p = r[r.length - 1];
      if (p && p.length + G.length <= maxN) p.push(...G);
      else r.push(G.slice());
    }
    return r;
  };
  g1 = tidy(g1, 5);
  for (const G of g1) {
    light(L0, G[0]);
    if (G.length > 2) light(L0, G[G.length - 1]);
    for (let m = 1; m < G.length; m++) {
      if (G.length > 2 && m === G.length - 1) break;
      const t = G.length > 2 ? m / (G.length - 1) : 0,
        a = G[0],
        b = G.length > 2 ? G[G.length - 1] : G[0],
        i = G[m];
      for (let k = 0; k < 8; k++) L0.tau[i * 8 + k] = L0.tau[a * 8 + k] * (1 - t) + L0.tau[b * 8 + k] * t;
      for (let k = 15; k < 19; k++) L0.d[i * LS + k] = L0.d[a * LS + k] * (1 - t) + L0.d[b * LS + k] * t;
    }
  }
  if (nf) {
    const d = L0.d,
      raw = new Float32Array(nf),
      reach = Math.max(0.4, Math.min(2.4, 0.1 * spec.H));
    let mean = 0,
      m2 = 0;
    const den = (x, y, z) => {
      const c = cell(x, y, z);
      return c < 0 ? 0 : grid[c];
    };
    for (let e = 0; e < nf; e++) {
      const o = e * LS,
        x = d[o],
        y = d[o + 1],
        z = d[o + 2],
        rl = Math.hypot(x, z) || 1,
        ox = x / rl,
        oz = z / rl;
      let s = 0;
      for (let k = 1; k <= 3; k++) {
        const r = (reach * k) / 3;
        s += den(x + ox * r * 0.5, y + r, z + oz * r * 0.5) + 0.7 * den(x + ox * r, y + r * 0.2, z + oz * r);
      }
      raw[e] = s;
      mean += s;
      m2 += s * s;
    }
    mean /= nf;
    const sd = Math.sqrt(Math.max(1e-6, m2 / nf - mean * mean));
    const jit = g.limbs.map(() => (R() - 0.5) * (spec.mid ? 0.05 : 0.2));
    for (let e = 0; e < nf; e++) {
      const o = e * LS;
      d[o + 20] = Math.max(0, Math.min(1, 0.5 - (0.28 * (raw[e] - mean)) / sd + jit[d[o + 13]]));
      if (d[o + 22]) d[o + 20] = Math.max(0, Math.min(1, 0.5 + (d[o + 20] - 0.5) * 0.55 + d[o + 22] * 0.9));
    }
  }
  if (nf) {
    const d = L0.d,
      rc = Math.max(0.4, Math.min(1.8, 0.08 * spec.H)),
      den = (x, y, z) => {
        const c = cell(x, y, z);
        return c < 0 ? 0 : grid[c];
      };
    const D6 = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ];
    const ao = [];
    for (let e = 0; e < nf; e += 3) ao.push(d[e * LS + 18]);
    ao.sort((a, b) => a - b);
    const lo = ao[(ao.length * 0.08) | 0],
      hi = Math.max(lo + 0.1, ao[(ao.length * 0.95) | 0]);
    let gm = 0;
    const G3 = new Float32Array(nf * 3);
    for (let e = 0; e < nf; e++) {
      const o = e * LS;
      let gx = 0,
        gy = 0,
        gz = 0;
      for (let s = 1; s <= 2; s++)
        for (const q of D6) {
          const r = rc * s * 0.6,
            v = den(d[o] + q[0] * r, d[o + 1] + q[1] * r, d[o + 2] + q[2] * r);
          gx -= q[0] * v;
          gy -= q[1] * v;
          gz -= q[2] * v;
        }
      G3[e * 3] = gx;
      G3[e * 3 + 1] = gy;
      G3[e * 3 + 2] = gz;
      gm += Math.hypot(gx, gy, gz);
    }
    gm = gm / nf || 1;
    for (let e = 0; e < nf; e++) {
      const o = e * LS,
        rl = Math.hypot(d[o], d[o + 2]) || 1,
        nm = g.out.nrm,
        j3 = fol[e] * 3,
        kw = 1.3,
        kg = spec.mid ? 0.5 : 0.9;
      const x = d[o + 15] * 0.6 + (d[o] / rl) * 0.5 + (G3[e * 3] / gm) * kg + nm[j3] * kw,
        y = d[o + 16] * 0.6 - 0.15 + (G3[e * 3 + 1] / gm) * kg + nm[j3 + 1] * kw,
        z = d[o + 17] * 0.6 + (d[o + 2] / rl) * 0.5 + (G3[e * 3 + 2] / gm) * kg + nm[j3 + 2] * kw,
        l = Math.hypot(x, y, z) || 1;
      d[o + 15] = x / l;
      d[o + 16] = y / l;
      d[o + 17] = z / l;
      d[o + 18] = 0.12 + 0.62 * Math.max(0, Math.min(1.1, (d[o + 18] - lo) / (hi - lo)));
    }
  }
  if (g.arch) lightArch(g, L0, LS);
  F.push(L0);
  const FAMS = [];
  let prev = L0,
    groups = g1;
  const gains = [0.88, 0.88, 0.88, 0.92];
  for (let k = 1; k < NLEV; k++) {
    if (k > 1) {
      const order = morton(prev),
        size =
          k === NLEV - 1
            ? Math.max(2, Math.ceil(prev.n / 14))
            : Math.min(4, Math.max(1, Math.floor(prev.n / (k === 3 ? 20 : 1))));
      groups = [];
      for (let i = 0; i < order.length; i += size) groups.push(order.slice(i, i + size));
    }
    const L = mk(groups.length);
    merge(prev, groups, L, gains[k - 1]);
    F.push(L);
    FAMS.push(groups);
    prev = L;
  }
  const AX = [new Int32Array(nf)];
  {
    const d0 = L0.d,
      q4 = (v) => Math.max(0, Math.min(15, Math.round(v))),
      qa = (a) => q4(Math.log2(Math.max(0.3, a)) * 6 + 7.5);
    const lum0 = new Float32Array(nf);
    let list = new Int32Array(nf),
      from = new Int32Array(nf + 1);
    for (let e = 0; e < nf; e++) {
      const o = e * LS,
        w = d0[o + 3] ** 2 / 4;
      AX[0][e] =
        (qa(Math.sqrt(((d0[o + 4] ** 2 + d0[o + 6] ** 2) / 6 + w) / (d0[o + 5] ** 2 / 3 + w + 1e-9))) << 17) |
        (8 << 21) |
        (8 << 28);
      let t = 0;
      for (let k = 0; k < 8; k++) t += Math.exp(-L0.tau[e * 8 + k] * 2.5);
      lum0[e] = (0.15 + t / 8) * (0.5 + d0[o + 20]);
      list[e] = e;
      from[e] = e;
    }
    from[nf] = nf;
    FAMS.forEach((gs, kk) => {
      const nl = new Int32Array(nf),
        nf2 = new Int32Array(gs.length + 1),
        X = new Int32Array(gs.length),
        L = F[kk + 1].d;
      let at = 0;
      gs.forEach((G, e) => {
        const s0 = at;
        for (const g2 of G) for (let m = from[g2]; m < from[g2 + 1]; m++) nl[at++] = list[m];
        nf2[e + 1] = at;
        let A = 0;
        for (let m = s0; m < at; m++) A += d0[nl[m] * LS + 9];
        X[e] = AX[0][nl[s0]];
        if (at - s0 < 2 || !A) return;
        const cx = L[e * LS],
          cy = L[e * LS + 1],
          cz = L[e * LS + 2],
          rl = Math.hypot(cx, cz) || 1,
          ox = cx / rl,
          oz = cz / rl;
        let vh = 0,
          vv = 0,
          ml = 0,
          sxy = 0,
          sxr = 0,
          vy = 0,
          vr = 0,
          my = 0,
          mr = 0;
        for (let m = s0; m < at; m++) {
          const i = nl[m],
            o = i * LS,
            a = d0[o + 9] / A,
            x = d0[o] - cx,
            y = d0[o + 1] - cy,
            z = d0[o + 2] - cz,
            r = x * ox + z * oz,
            w = d0[o + 3] ** 2 / 4,
            l = lum0[i];
          vh += a * ((x * x + z * z) / 2 + (d0[o + 4] ** 2 + d0[o + 6] ** 2) / 6 + w);
          vv += a * (y * y + d0[o + 5] ** 2 / 3 + w);
          ml += a * l;
          my += a * y;
          mr += a * r;
          sxy += a * y * l;
          sxr += a * r * l;
          vy += a * y * y;
          vr += a * r * r;
        }
        ml = Math.max(ml, 1e-4);
        const gy = (sxy - my * ml) / Math.sqrt(Math.max(1e-6, vy - my * my)) / ml,
          gr = (sxr - mr * ml) / Math.sqrt(Math.max(1e-6, vr - mr * mr)) / ml;
        X[e] = (qa(Math.sqrt(vh / vv)) << 17) | (q4(gy * 14 + 8) << 21) | (q4(gr * 14 + 8) << 28);
      });
      AX.push(X);
      list = nl;
      from = nf2;
    });
  }
  const W = [];
  for (let k = 0; k < NLEV; k++) {
    const ws = build(null, k),
      stride = [1, 2, 3, 5, 5][k],
      items = [];
    for (let i = 0; i < ws.length;) {
      const a = ws[i] * SF;
      let j = i;
      while (j + 1 < ws.length && j - i + 1 < stride && ws[j + 1] === ws[j] + 1) {
        const b = ws[j] * SF,
          c = ws[j + 1] * SF;
        if (f[c + 9] !== f[a + 9] || Math.abs(f[b] + f[b + 3] - f[c]) + Math.abs(f[b + 1] + f[b + 4] - f[c + 1]) > 1e-3)
          break;
        j++;
      }
      items.push([ws[i], ws[j]]);
      i = j + 1;
    }
    const L = mk(items.length);
    items.forEach(([i, j], e) => {
      put(L, e, i);
      const a = i * SF,
        b = j * SF,
        q = e * LS,
        d = L.d;
      for (let c = 0; c < 3; c++) {
        const p0 = f[a + c],
          p1 = f[b + c] + f[b + 3 + c];
        d[q + c] = (p0 + p1) / 2;
        d[q + 4 + c] = (p1 - p0) / 2;
      }
      d[q + 7] = f[b + 12] - f[a + 11];
      d[q + 3] = (f[a + 6] + f[b + 6]) * 0.5 * 0.95 * (fol.length ? 1 : 1 + 0.35 * k);
      if (fol.length) {
        if (k === 0 && e % 2 && Math.abs(d[q] - d[q - LS]) < 0.6) {
          L.tau.set(L.tau.subarray((e - 1) * 8, e * 8), e * 8);
          d.copyWithin(q + 15, q - LS + 15, q - LS + 19);
        } else light(L, e);
      } else {
        for (let t = 0; t < 8; t++) L.tau[e * 8 + t] = 0;
        d[q + 16] = 1;
        d[q + 18] = 0.9;
      }
    });
    W.push(L);
  }
  const AC = g.arch ? archCodes(g, F, FAMS, LS) : null;
  const total = F.reduce((s, l) => s + l.n, 0) + W.reduce((s, l) => s + l.n, 0);
  const buf = new ArrayBuffer(Math.max(1, total) * EW * 4),
    fl = new Float32Array(buf),
    u = new Uint32Array(buf);
  const base = [];
  let acc = 0;
  for (let k = 0; k < NLEV; k++) {
    base.push(acc);
    acc += F[k].n + W[k].n;
  }
  const levels = [];
  for (let k = 0; k < NLEV - 1; k++) {
    const d = F[k].d,
      p = F[k + 1].d,
      acc = new Float32Array(F[k + 1].n),
      pick = new Float32Array(F[k + 1].n).map(() => R());
    for (let i = 0; i < F[k].n; i++) {
      const q = i * LS,
        j = d[q + 14],
        sh = (d[q + 9] / Math.max(1e-9, p[j * LS + 9])) * gains[k];
      if (pick[j] >= 0 && (acc[j] + sh > pick[j] || acc[j] + sh > 0.999)) {
        d[q + 21] = 1;
        pick[j] = -1;
      }
      acc[j] += sh;
    }
  }
  for (let k = 0; k < NLEV; k++) {
    let e = base[k],
      mean = 0;
    for (const L of [F[k], W[k]])
      for (let i = 0; i < L.n; i++, e++) {
        const q = i * LS,
          d = L.d,
          o = e * EW;
        for (let c = 0; c < 8; c++) fl[o + c] = d[q + c];
        const T = (t) => b8(L.tau[i * 8 + t] / 8);
        u[o + 8] = (T(0) | (T(1) << 8) | (T(2) << 16) | (T(3) << 24)) >>> 0;
        u[o + 9] = (T(4) | (T(5) << 8) | (T(6) << 16) | (T(7) << 24)) >>> 0;
        u[o + 10] =
          (b8(d[q + 15] * 0.5 + 0.5) |
            (b8(d[q + 16] * 0.5 + 0.5) << 8) |
            (b8(d[q + 17] * 0.5 + 0.5) << 16) |
            (b8(d[q + 18]) << 24)) >>>
          0;
        const kind = d[q + 8];
        u[o + 11] =
          (kind |
            (b8(kind >= 4 ? d[q + 10] : d[q + 10] * 0.4 + 0.5) << 4) |
            (b8(d[q + 11] / 8) << 12) |
            (b8(d[q + 12]) << 20) |
            (k << 28)) >>>
          0;
        u[o + 12] = d[q + 14] >= 0 && k < NLEV - 1 ? base[k + 1] + d[q + 14] : 0xffffffff;
        fl[o + 13] = g.limbs[d[q + 13]].freq;
        if (AC && L === F[k]) u[o + 13] = ((u[o + 13] & 0xfff00000) | AC[k][i]) >>> 0;
        const rel8 = b8(d[q + 20]);
        let ratio = 1;
        if (d[q + 14] >= 0 && k < NLEV - 1) ratio = d[q + 9] / Math.max(1e-6, F[k + 1].d[d[q + 14] * LS + 9]);
        u[o + 14] =
          (rel8 | (b8(Math.sqrt(Math.min(1, ratio))) << 8) | (d[q + 21] ? 65536 : 0) | (L === F[k] ? AX[k][i] : 0)) >>>
          0;
        u[o + 15] = (R() * 4294967295) >>> 0;
        if (kind < 4) mean += d[q + 9];
      }
    levels.push({ nf: F[k].n, first: base[k], count: F[k].n + W[k].n, mean: F[k].n ? mean / F[k].n : 0.15 * 3 ** k });
  }
  if (g.hid)
    for (let k = 0; k < 4; k++)
      levels[k].hid = g.hid.filter((w) => w >= wth[k] * ((spec.H / 20) * 0.6 + 0.4)).length / [1, 2, 3, 5][k];
  const TW = (18 + 9) * 4,
    tbuf = new ArrayBuffer(g.trunks.length * TW * 4),
    tf = new Float32Array(tbuf),
    tu = new Uint32Array(tbuf);
  g.trunks.forEach((t, n) => {
    const o = n * TW,
      P = t.pts;
    tf.set([t.log ? 1 : 0, t.dead, t.char || 0, Math.min(t.deadFrom, 1e4)], o);
    const cum = [0];
    for (let i = 1; i < P.length; i++)
      cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]));
    let j = 0;
    for (let r = 0; r <= 16; r++) {
      const x =
        t.log || t.sub
          ? r / 16
          : r === 0
            ? 0
            : (cum[1] + (cum.at(-1) - cum[1]) * Math.pow((r - 1) / 15, 1.5)) / cum.at(-1);
      const s = x * cum.at(-1);
      while (j < P.length - 2 && cum[j + 1] < s) j++;
      const w = Math.min(1, Math.max(0, (s - cum[j]) / (cum[j + 1] - cum[j] || 1)));
      const q = [0, 1, 2, 3].map((c) => P[j][c] + (P[j + 1][c] - P[j][c]) * w);
      tf.set(q, o + 4 + r * 4);
      let T = [0, 0, 0, 0, 0, 0, 0, 0];
      if (fol.length)
        T = SD.map((d) => b8(trace(q[0] + d[0] * q[3], q[1], q[2] + d[2] * q[3], d[0], d[1], d[2], stepL * 0.7) / 8));
      const w0 = o + 72 + r * 2;
      tu[w0] = (T[0] | (T[1] << 8) | (T[2] << 16) | (T[3] << 24)) >>> 0;
      tu[w0 + 1] = (T[4] | (T[5] << 8) | (T[6] << 16) | (T[7] << 24)) >>> 0;
    }
  });
  if (AC) {
    const s = g.archMean / levels[0].mean;
    for (const l of levels) l.mean *= s;
  }
  for (let k = 1; k < NLEV; k++) levels[k].mean = Math.max(levels[k].mean, levels[k - 1].mean * 1.5);
  return { g, buf, total, levels, totalA, R0, F, W, LS, tbuf, ntr: g.trunks.length, ext };
}
