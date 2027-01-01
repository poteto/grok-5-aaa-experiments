import * as W from '../../../layout.js';
import { Mesh, makeRng } from '../../../gen/kit.js';
import { RING, FRAME } from '../../../gen/arch-frame-plan.js';
import { ARCH } from '../../../gen/arch-wing-plan.js';
import { SHOTS } from '../../../shots.js';
import { galleryColumn, wingColumn } from './ironA-column.js';
import { clamp, mix, ss } from './ironA-cast.js';
import { exposure } from './ironA-wear.js';

function apparent(x, z) {
  let best = 99;
  for (const s of SHOTS || []) {
    if (!s.p0 || !s.q0) continue;
    for (const [p, t] of [
      [s.p0, s.q0],
      [s.p1 || s.p0, s.q1 || s.q0],
    ]) {
      const fx = t[0] - p[0],
        fz = t[2] - p[2],
        fl = Math.hypot(fx, fz) || 1,
        dx = x - p[0],
        dz = z - p[2],
        d = (dx * fx + dz * fz) / fl,
        side = Math.abs(dx * fz - dz * fx) / fl;
      const k = 10.125 / (s.mm || 24);
      if (d > 0.3 && side < (d * k * 16) / 9 + 0.3) best = Math.min(best, (d * k) / 0.42);
    }
  }
  return best;
}

export function sites() {
  const out = [];
  if (RING && FRAME?.columns?.length) {
    const H = +(RING.y - 0.04 - RING.g).toFixed(2),
      spring = H - RING.rise + 0.01;
    RING.ang.forEach((t, i) => {
      const [x, z] = FRAME.columns[i];
      let nx = Math.cos(t) / RING.a,
        nz = Math.sin(t) / RING.b;
      const l = Math.hypot(nx, nz);
      nx /= l;
      nz /= l;
      const ax = nz,
        az = -nx;
      const ix = RING.cx + RING.ai * Math.cos(t) - x,
        iz = RING.cz + RING.bi * Math.sin(t) - z;
      const inner = Math.atan2(ix * nx + iz * nz, ix * ax + iz * az);
      out.push({
        id: i,
        kind: 'gallery',
        src: 'frame',
        x,
        z,
        H,
        spring,
        ax,
        az,
        nx,
        nz,
        dirs: [0, Math.PI, inner],
        g: Math.max(0, W.groundH(x, z)),
        near: apparent(x, z),
      });
    });
  }
  if (ARCH && ARCH.pw != null) {
    const x = ARCH.pw,
      z = ARCH.z,
      g = Math.max(0.14, W.groundH(x, z) + 0.06);
    out.push({
      id: 100,
      kind: 'wing',
      src: 'wing',
      x,
      z,
      y0: g + 0.16,
      H: ARCH.sw - 0.03,
      ax: 1,
      az: 0,
      nx: 0,
      nz: 1,
      g,
      near: apparent(x, z),
    });
  }
  return out;
}

export function oldRange(g, s) {
  const P = g.position,
    E = g.extra,
    n = P.length / 3;
  if (s.kind === 'gallery') {
    for (let i = 0; i < n; i++) {
      const dx = P[i * 3] - s.x,
        dz = P[i * 3 + 2] - s.z,
        y = P[i * 3 + 1];
      if (y > -0.05 || y < -0.2 || Math.abs(dx) > 0.2 || Math.abs(dz) > 0.2) continue;
      const id = E[i * 4 + 3];
      let j = i,
        top = 0;
      while (
        j < n &&
        E[j * 4 + 3] === id &&
        Math.abs(P[j * 3] - s.x) < 0.3 &&
        Math.abs(P[j * 3 + 2] - s.z) < 0.3 &&
        P[j * 3 + 1] < s.H + 0.01
      ) {
        top = Math.max(top, P[j * 3 + 1]);
        j++;
      }
      if (top > s.H - 0.05 && j - i > 300) return [i, j];
      i = j;
    }
    return null;
  }
  const inside = (i) =>
    Math.abs(P[i * 3] - s.x) < 0.17 &&
    Math.abs(P[i * 3 + 2] - s.z) < 0.185 &&
    P[i * 3 + 1] > s.y0 - 0.01 &&
    P[i * 3 + 1] < s.H + 0.031;
  for (let i = 0; i < n; i++)
    if (inside(i)) {
      let j = i;
      while (j < n && inside(j)) j++;
      if (j - i > 500) return [i, j];
      i = j;
    }
  return null;
}

export function castSite(s) {
  const q = s.near < 5 ? 1 : 0.6;
  return s.kind === 'gallery' ? galleryColumn(s.H, s.spring, s.dirs, q) : wingColumn(s.y0, s.H, q);
}

export function measure(g, v0, v1, I, t0, t1) {
  const P = g.position,
    C = g.color,
    E = g.extra,
    o = { col: [0, 0, 0], ao: 0, wear: 0, moss: 0, wet: 0, rnd: E[v0 * 4 + 3], area: 0 },
    prof = new Float32Array(24),
    pa = new Float32Array(24);
  for (let t = t0; t < t1; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    if (a < v0 || a >= v1) continue;
    if (P[a * 3 + 1] < 0) continue;
    const A = triArea(P, a * 3, b * 3, c * 3) / 3;
    o.area += A * 3;
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4 - i; j++) {
        const u = (i + 0.33) / 4,
          w = (j + 0.33) / 4,
          s = 1 - u - w,
          y = P[a * 3 + 1] * s + P[b * 3 + 1] * u + P[c * 3 + 1] * w,
          k = clamp(Math.floor(y / 0.2), 0, 23),
          wt = A * 0.3;
        prof[k] += (E[a * 4] * s + E[b * 4] * u + E[c * 4] * w) * wt;
        pa[k] += wt;
      }
    for (const v of [a, b, c]) {
      for (let k = 0; k < 3; k++) o.col[k] += C[v * 4 + k] * A;
      o.ao += C[v * 4 + 3] * A;
      o.wear += E[v * 4] * A;
      o.moss += E[v * 4 + 1] * A;
      o.wet += E[v * 4 + 2] * A;
    }
  }
  const k = 1 / (o.area || 1);
  o.col = o.col.map((v) => v * k);
  o.ao *= k;
  o.wear *= k;
  o.moss *= k;
  o.wet *= k;
  let tw = 0,
    ta = 0;
  for (let i = 0; i < 24; i++) {
    tw += prof[i];
    ta += pa[i];
  }
  if (ta > 0) o.wear = tw / ta;
  const sm = Array.from({ length: 24 }, (_, i) => {
    let s = 0,
      w = 0;
    for (let j = Math.max(0, i - 2); j <= Math.min(23, i + 2); j++) {
      s += prof[j];
      w += pa[j];
    }
    return w > 1e-7 ? s / w : o.wear;
  });
  o.at = (y) => {
    const f = clamp(y / 0.2 - 0.5, 0, 22.99),
      i = Math.floor(f);
    return mix(sm[i], sm[i + 1], f - i);
  };
  return o;
}
function triArea(P, a, b, c) {
  const ux = P[b] - P[a],
    uy = P[b + 1] - P[a + 1],
    uz = P[b + 2] - P[a + 2],
    vx = P[c] - P[a],
    vy = P[c + 1] - P[a + 1],
    vz = P[c + 2] - P[a + 2];
  return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
}

export function prepareSite(s) {
  const { m, joints } = castSite(s),
    rng = makeRng(977 + s.id * 31);
  const e = 0.3,
    gx = W.pathSD(s.x - e, s.z) - W.pathSD(s.x + e, s.z),
    gz = W.pathSD(s.x, s.z - e) - W.pathSD(s.x, s.z + e),
    gl = Math.hypot(gx, gz) || 1;
  const reach = 1 - ss(0.3, 2.5, W.pathSD(s.x, s.z));
  const fa = Math.atan2((gx * s.nx + gz * s.nz) / gl, (gx * s.ax + gz * s.az) / gl);
  let supply = 0.5 + (W.moisture ? W.moisture(s.x, s.z) : 0.4);
  for (const L of W.LEAKS || [])
    if (L.p && L.p[1] > s.g + 1)
      supply += (L.strength || 0.5) * Math.exp(-((Math.hypot(L.p[0] - s.x, L.p[2] - s.z) / ((L.r || 0.5) + 1)) ** 2));
  const { touch, wet } = exposure(m, { g: s.g, top: s.H, face: fa, reach, supply: Math.min(supply, 2), rng });
  const live = joints.map(() => (rng() < 0.6 ? rng.range(0.6, 1.2) : 0.25));
  return {
    d: m.d.slice(0, m.n * 20),
    idx: m.idx.slice(0, m.ni),
    joints,
    live,
    touch,
    wet,
    uo: rng() * 3,
    vo: 1 + rng() * 5,
    supply,
  };
}

export function dress(c, s, old) {
  const { d, idx, joints, live } = c,
    m = { d, idx, n: d.length / 20, ni: idx.length };
  const N = m.n,
    cause = new Float32Array(N),
    tone = new Float32Array(N),
    ao = new Float32Array(N);
  const J = joints.slice().sort((a, b) => a - b);
  for (let i = 0; i < N; i++) {
    const o = i * 20,
      y = d[o + 1],
      cv = d[o + 13],
      cav = d[o + 15],
      h = y - s.g;
    let up = 9,
      dn = 9,
      act = 0;
    for (let k = 0; k < J.length; k++) {
      const dy = J[k] - y;
      if (dy >= -0.03 && dy < up) up = Math.max(0, dy);
      if (dy <= 0.03 && -dy < dn) dn = Math.max(0, -dy);
      act = Math.max(act, live[k] * Math.exp(-Math.abs(dy) / 0.1));
    }
    const edge = Math.max(0, cv),
      foot = 1 - ss(0.05, 0.6, h),
      hit = c.touch[i],
      wet = c.wet[i];
    const was = old.at(y) / (old.wear || 1);
    cause[i] = Math.min(
      3.5,
      mix(1, was, 0.8) *
        ((0.6 + 0.6 * edge) *
          (1 - 0.3 * cav) *
          mix(1, d[o + 16], 0.6) *
          (0.7 + 0.5 * wet) *
          (1 + 0.8 * act * (0.5 + wet)) +
          1.2 * hit),
    );
    tone[i] = (1 + 0.07 * edge - 0.2 * cav) * (1 - 0.1 * foot);
    ao[i] = 1 - 0.32 * cav;
    d[o + 12] = -(1 + Math.min(up, 4));
    d[o + 14] = -(1 + Math.min(dn, 4));
    d[o + 17] = 0.1 + wet * (0.5 + cav);
  }
  const wA = new Float32Array(N),
    I = m.idx;
  for (let t = 0; t < m.ni; t += 3) {
    const a = I[t],
      b = I[t + 1],
      cc = I[t + 2];
    if (d[a * 20 + 1] < s.g - 0.02) continue;
    const A = triArea(d, a * 20, b * 20, cc * 20) / 3;
    wA[a] += A;
    wA[b] += A;
    wA[cc] += A;
  }
  const mean = (f) => {
    let s1 = 0,
      s2 = 0;
    for (let i = 0; i < N; i++) {
      s1 += f(i) * wA[i];
      s2 += wA[i];
    }
    return s1 / (s2 || 1);
  };
  const NB = 12,
    bc = new Float32Array(NB),
    bw = new Float32Array(NB),
    band = (i) => clamp(Math.floor(d[i * 20 + 1] / 0.4), 0, NB - 1);
  for (let i = 0; i < N; i++) {
    const b = band(i);
    bc[b] += cause[i] * wA[i];
    bw[b] += old.at(d[i * 20 + 1]) * wA[i];
  }
  const gain = Array.from({ length: NB }, (_, b) => {
    let c = 0,
      w = 0;
    for (let j = Math.max(0, b - 1); j <= Math.min(NB - 1, b + 1); j++) {
      const k = j === b ? 3 : 1;
      c += bc[j] * k;
      w += bw[j] * k;
    }
    return c > 0 ? w / c : 0;
  });
  const gainAt = (y) => {
    const f = clamp(y / 0.4 - 0.5, 0, NB - 1.01),
      i = Math.floor(f);
    return mix(gain[i] || gain[i + 1], gain[i + 1] || gain[i], f - i);
  };
  const mt = mean((i) => tone[i]) || 1,
    ma = mean((i) => ao[i]) || 1,
    mm = mean((i) => d[i * 20 + 17]) || 1;
  const { uo, vo } = c;
  for (let i = 0; i < N; i++) {
    const o = i * 20,
      x = d[o],
      z = d[o + 2],
      nx = d[o + 3],
      nz = d[o + 5];
    d[o] = s.x + x * s.ax + z * s.nx;
    d[o + 2] = s.z + x * s.az + z * s.nz;
    d[o + 3] = nx * s.ax + nz * s.nx;
    d[o + 5] = nx * s.az + nz * s.nz;
    d[o + 6] += uo;
    d[o + 7] += vo;
    const t = tone[i] / mt;
    for (let k = 0; k < 3; k++) d[o + 8 + k] = clamp(old.col[k] * t);
    d[o + 11] = clamp(ao[i] * Math.min(1.12, old.ao / ma), 0.3, 1);
    d[o + 16] = clamp(cause[i] * gainAt(d[o + 1]), 0, 0.8);
    d[o + 17] = clamp((old.moss * d[o + 17]) / mm);
    d[o + 18] = old.wet;
    d[o + 19] = old.rnd;
  }
  return m;
}

export function recast(parts, ready = {}) {
  const out = new Mesh(65536),
    stats = { cols: 0, removed: 0, added: 0 },
    cuts = new Map();
  for (const s of sites()) {
    const p = parts.find((q) => q.gen === s.src && q.mat === 'iron' && !q.instances && q.geometry?.index);
    if (!p) continue;
    const g = p.geometry,
      R = oldRange(g, s);
    if (!R) continue;
    let C = cuts.get(p);
    if (!C) cuts.set(p, (C = { drop: new Uint8Array(g.position.length / 3) }));
    const I = g.index;
    let t0 = -1,
      t1 = -1;
    for (let t = 0; t < I.length; t += 3)
      if (I[t] >= R[0] && I[t] < R[1]) {
        if (t0 < 0) t0 = t;
        t1 = t + 3;
      } else if (t0 >= 0 && t - t1 > 3000) break;
    const old = measure(g, R[0], R[1], I, t0, t1);
    if (!old.area) continue;
    C.drop.fill(1, R[0], R[1]);
    out.add(dress(ready[s.id] || prepareSite(s), s, old));
    stats.cols++;
  }
  const res = parts.map((p) => {
    const C = cuts.get(p);
    if (!C) return p;
    const I = p.geometry.index,
      J = new Uint32Array(I.length);
    let n = 0;
    for (let t = 0; t < I.length; t += 3) {
      if (C.drop[I[t]]) {
        stats.removed++;
        continue;
      }
      J[n++] = I[t];
      J[n++] = I[t + 1];
      J[n++] = I[t + 2];
    }
    return { ...p, geometry: { ...p.geometry, index: J.slice(0, n) } };
  });
  stats.added = out.ni / 3;
  if (out.ni) res.push({ name: 'ironA-columns', mat: 'iron', geometry: out.build(), gen: 'frame', lod: false });
  return { parts: res, stats };
}
