import { vnoise, fbm } from './bake.js';
import { CM } from './remap.js';

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function composeMap(o) {
  const { O, L, ax, ay, ground, path } = o;
  const NU = CM.nu,
    NV = CM.nv;
  let s = (o.seed || 5) * 9301 + 49297;
  const R = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  const uvOf = (x, y, z) => {
    const a = x - O[0],
      b = y - O[1],
      c = z - O[2];
    return [a * ax[0] + c * ax[2], a * ay[0] + b * ay[1] + c * ay[2], a * L[0] + b * L[1] + c * L[2]];
  };
  const fu0 = Math.asinh((CM.u0 - CM.uc) / CM.uk),
    fu1 = Math.asinh((CM.u1 - CM.uc) / CM.uk);
  const fv0 = Math.asinh((CM.v0 - CM.vc) / CM.vk),
    fv1 = Math.asinh((CM.v1 - CM.vc) / CM.vk);
  const iu = (u) => ((Math.asinh((u - CM.uc) / CM.uk) - fu0) / (fu1 - fu0)) * NU;
  const iv = (v) => ((Math.asinh((v - CM.vc) / CM.vk) - fv0) / (fv1 - fv0)) * NV;
  const U = Float32Array.from(
    { length: NU },
    (_, i) => CM.uc + CM.uk * Math.sinh(fu0 + ((i + 0.5) / NU) * (fu1 - fu0)),
  );
  const V = Float32Array.from(
    { length: NV },
    (_, j) => CM.vc + CM.vk * Math.sinh(fv0 + ((j + 0.5) / NV) * (fv1 - fv0)),
  );
  const du = Float32Array.from(U, (u) => (Math.hypot(CM.uk, u - CM.uc) * (fu1 - fu0)) / NU);
  const dv = Float32Array.from(V, (v) => (Math.hypot(CM.vk, v - CM.vc) * (fv1 - fv0)) / NV);
  const T = new Float32Array(NU * NV).fill(1);
  const at = (i, j) => i * NV + j;
  const B = 0.1,
    b0 = -30,
    NB = 500;
  const lo = new Float32Array(NB).fill(1e9),
    hi = new Float32Array(NB).fill(-1e9),
    dwell = new Float32Array(NB),
    alo = new Float32Array(NB).fill(1e9),
    ahi = new Float32Array(NB).fill(-1e9);
  const bin = (u) => clamp(Math.floor((u - b0) / B), 0, NB - 1);
  let uMin = 1e9,
    uMax = -1e9;
  for (const p of path) {
    const g = ground(p[0], p[2]),
      [u, v, al] = uvOf(p[0], g, p[2]),
      [, vt] = uvOf(p[0], Math.max(p[1], g) + (p[3] ?? 0.3), p[2]);
    const k = bin(u);
    lo[k] = Math.min(lo[k], v);
    hi[k] = Math.max(hi[k], vt);
    dwell[k] += 1;
    alo[k] = Math.min(alo[k], al);
    ahi[k] = Math.max(ahi[k], al);
    uMin = Math.min(uMin, u);
    uMax = Math.max(uMax, u);
  }
  {
    let last = -1;
    for (let k = 0; k < NB; k++)
      if (lo[k] < 1e8) {
        if (last >= 0 && k - last > 1)
          for (let m = last + 1; m < k; m++) {
            const t = (m - last) / (k - last);
            for (const A of [lo, hi, alo, ahi]) A[m] = A[last] + (A[k] - A[last]) * t;
          }
        last = k;
      }
  }
  const k0 = bin(uMin),
    k1 = bin(uMax);
  for (let k = 0; k < k0; k++) for (const A of [lo, hi, alo, ahi]) A[k] = A[k0];
  for (let k = k1 + 1; k < NB; k++) for (const A of [lo, hi, alo, ahi]) A[k] = A[k1];
  const dil = (A, r, f) =>
    Float32Array.from(A, (_, k) => {
      let m = A[k];
      for (let d = -r; d <= r; d++) m = f(m, A[clamp(k + d, 0, NB - 1)]);
      return m;
    });
  const LO = dil(lo, 6, Math.min),
    HI = dil(hi, 6, Math.max);
  let sMin = 1e9,
    sMax = -1e9;
  {
    const dw = Float32Array.from(dwell, (_, k) => {
      let m = 0;
      for (let d = -2; d <= 2; d++) m += dwell[clamp(k + d, 0, NB - 1)];
      return m;
    });
    const mx = Math.max(...dw);
    for (let k = 0; k < NB; k++)
      if (dw[k] > mx * 0.3) {
        sMin = Math.min(sMin, b0 + k * B);
        sMax = Math.max(sMax, b0 + k * B);
      }
  }
  const loAt = (u) => LO[bin(u)],
    hiAt = (u) => HI[bin(u)];
  const stroke = (x0, y0, x1, y1, r0, r1, soft, k = 1) => {
    const pad = Math.max(r0, r1) + soft + 0.05;
    const i0 = clamp(Math.floor(iu(Math.min(x0, x1) - pad)) - 1, 0, NU - 1),
      i1 = clamp(Math.ceil(iu(Math.max(x0, x1) + pad)) + 1, 0, NU - 1);
    const j0 = clamp(Math.floor(iv(Math.min(y0, y1) - pad)) - 1, 0, NV - 1),
      j1 = clamp(Math.ceil(iv(Math.max(y0, y1) + pad)) + 1, 0, NV - 1);
    const dx = x1 - x0,
      dy = y1 - y0,
      dd = dx * dx + dy * dy || 1e-6;
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const x = U[i] - x0,
          y = V[j] - y0,
          t = clamp((x * dx + y * dy) / dd),
          d = Math.hypot(x - dx * t, y - dy * t),
          r = r0 + (r1 - r0) * t;
        const w = Math.max(soft, Math.max(du[i], dv[j]) * 0.8),
          rr = Math.max(r, w * 0.6);
        const c = 1 - ss(rr - w, rr + w, d);
        if (c > 0) {
          const q = at(i, j),
            val = 1 - c * k * Math.min(1, 0.25 + r / (w * 1.2));
          if (val < T[q]) T[q] = val;
        }
      }
  };
  const limb = (x, y, a, len, r, soft, depth, k = 1, lim = null) => {
    const n = 5;
    let px = x,
      py = y;
    for (let i = 0; i < n; i++) {
      a += (R() - 0.5) * 0.35;
      const nx = px + (Math.cos(a) * len) / n,
        ny = py + ((Math.sin(a) * len) / n) * 0.6;
      if (lim && !lim(nx, ny)) return;
      stroke(px, py, nx, ny, r * (1 - (0.75 * i) / n), r * (1 - (0.75 * (i + 1)) / n), soft, k);
      if (depth > 0 && i > 0 && R() < 0.65)
        limb(nx, ny, a + (R() < 0.5 ? -1 : 1) * (0.35 + R() * 0.5), len * 0.55, r * 0.6, soft, depth - 1, k, lim);
      px = nx;
      py = ny;
    }
  };
  const trunk = (
    u,
    v0,
    v1,
    r,
    { lean = 0, soft = 0.025, k = 1, limbs = 0.5, taper = 0.5, fork = 0, wob = 0.05, lim = null, tip = false } = {},
  ) => {
    const seg = Math.max(2, Math.ceil((v1 - v0) / 0.3)),
      ph = R() * 50;
    let px = u,
      py = v0;
    for (let i = 0; i < seg; i++) {
      const t0 = i / seg,
        t1 = (i + 1) / seg,
        ny = v0 + (v1 - v0) * t1;
      const nx = u + lean * (ny - v0) + (vnoise(ny * 0.8 + ph, ph) - 0.5) * wob * 4;
      const rr = (t) =>
        r *
        (1 - taper * t) *
        (tip ? Math.min(1, (1 - t) * 6 + 0.15) : 1) *
        (0.92 + 0.16 * vnoise(t * seg * 0.7 + ph, 3.3));
      stroke(px, py, nx, ny, rr(t0), rr(t1), soft, k);
      if (R() < limbs * 0.35)
        limb(
          nx,
          ny,
          Math.PI / 2 + (R() < 0.5 ? -1 : 1) * (0.6 + R() * 0.6),
          0.8 + R() * 1.2,
          Math.max(0.05, r * 0.5),
          soft,
          1,
          k,
          lim,
        );
      if (fork && Math.abs(t1 - fork) < 0.5 / seg)
        trunk(nx, ny, v1, r * 0.7, { lean: lean + (R() < 0.5 ? -1 : 1) * 0.35, soft, k, limbs, taper, wob, lim, tip });
      px = nx;
      py = ny;
    }
  };
  const mass = (cu, cv, ru, rv, k = 1, soft = 0.08, lace = 0.5, lim = null) => {
    const i0 = clamp(Math.floor(iu(cu - ru * 1.6)), 0, NU - 1),
      i1 = clamp(Math.ceil(iu(cu + ru * 1.6)), 0, NU - 1);
    const j0 = clamp(Math.floor(iv(cv - rv * 1.6)), 0, NV - 1),
      j1 = clamp(Math.ceil(iv(cv + rv * 1.6)), 0, NV - 1);
    const ph = R() * 100;
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const x = U[i],
          y = V[j];
        if (lim && !lim(x, y)) continue;
        const e = Math.hypot((x - cu) / ru, (y - cv) / rv);
        const n = (fbm(x * 1.3 + ph, y * 2.4, 3) - 0.5) * 1.3 + (vnoise(x * 6 + ph, y * 10) - 0.5) * lace;
        const c = ss(0, soft * 3, 1 - e + n);
        if (c > 0) {
          const q = at(i, j),
            val = 1 - c * k;
          if (val < T[q]) T[q] = val;
        }
      }
  };
  const spruce = (u, v0, h, w, soft = 0.03, k = 1) => {
    const tiers = Math.max(4, Math.round(h * 7));
    stroke(u, v0, u + 0.02, v0 + h, 0.05, 0.02, soft, k);
    for (let t = 0; t < tiers; t++) {
      const f = t / tiers,
        y = v0 + h * f,
        ww = w * (1 - f) ** 0.9 * (0.75 + R() * 0.5);
      for (const sg of [-1, 1])
        stroke(u, y + 0.04, u + sg * ww, y - 0.03 - R() * 0.05, 0.07 * (1 - f * 0.5) + 0.02, 0.02, soft, k);
    }
  };
  const views = (o.views || []).map((V0) => {
    const c = V0.cam,
      nz = (a) => {
        const l = Math.hypot(...a) || 1;
        return a.map((x) => x / l);
      };
    const f = nz([0, 1, 2].map((i) => c.target[i] - c.position[i])),
      r = nz([-f[2], 0, f[0]]);
    const up = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const ty = Math.tan((c.fovY * Math.PI) / 360),
      tx = (ty * 16) / 9;
    const ray = (sx, sy) => nz([0, 1, 2].map((i) => f[i] + r[i] * (sx * 2 - 1) * tx + up[i] * (1 - sy * 2) * ty));
    const hit = (sx, sy, max = 140) => {
      const d = ray(sx, sy);
      let t = 0.3;
      while (t < max) {
        const p = [0, 1, 2].map((i) => c.position[i] + d[i] * t);
        const g = ground(p[0], p[2]);
        if (p[1] < g) return uvOf(p[0], g, p[2]);
        t += 0.03 + t * 0.015;
      }
      return null;
    };
    const air = (sx, sy, t) => {
      const d = ray(sx, sy);
      return uvOf(...[0, 1, 2].map((i) => c.position[i] + d[i] * t));
    };
    const proj = (p) => {
      const q = [0, 1, 2].map((i) => p[i] - c.position[i]),
        dd = (a) => q[0] * a[0] + q[1] * a[1] + q[2] * a[2],
        z = Math.max(dd(f), 0.1);
      return [(dd(r) / z / tx + 1) / 2, (1 - dd(up) / z / ty) / 2, z];
    };
    return { ...V0, hit, air, proj, ty, fox3: V0.fox, fox: proj([V0.fox[0], ground(V0.fox[0], V0.fox[2]), V0.fox[2]]) };
  });
  let side = 0;
  for (const v of views) if (!v.wide) side += uvOf(...v.cam.position)[0] - uvOf(...v.fox3)[0];
  if (!side) for (const v of views) side += uvOf(...v.cam.position)[0];
  const sg = side < 0 ? -1 : 1;
  const F0 = sg > 0 ? uMax : uMin,
    F1 = sg > 0 ? uMin : uMax;
  const vf = loAt(F0),
    vr = loAt(F1);
  let p0 = Math.min(sMin, sMax),
    p1 = Math.max(sMin, sMax);
  for (const p of o.pool || []) {
    const u = uvOf(p[0], p[1], p[2])[0];
    p0 = Math.min(p0, u);
    p1 = Math.max(p1, u);
  }
  if (p1 - p0 > 5) {
    const c = (o.pool || []).map((p) => uvOf(...p)[0]);
    if (c.length) {
      p0 = Math.min(...c);
      p1 = Math.max(...c);
    }
  }
  const inPool = (u, m = 0.7) => u > p0 - m && u < p1 + m;
  const inBand = (u) => u > uMin - 0.5 && u < uMax + 0.5;
  const placed = [];
  const free = (u, gap) => !placed.some((q) => Math.abs(q - u) < gap);
  const order = views
    .slice()
    .sort((a, b) => (b.hunt ? 1 : 0) - (a.hunt ? 1 : 0) || (a.wide ? 1 : 0) - (b.wide ? 1 : 0));
  const spots = [];
  for (const p of o.holds || []) {
    const g = ground(p[0], p[2]),
      q = uvOf(p[0], g, p[2]);
    const near_ = spots.find((s) => Math.abs(s[0] - q[0]) < 0.6);
    if (near_) {
      near_[3]++;
      near_[4] = Math.min(near_[4], q[0]);
      near_[5] = Math.max(near_[5], q[0]);
      near_[6] = Math.min(near_[6], q[1]);
      continue;
    }
    spots.push([q[0], q[1], q[2], 1, q[0], q[0], q[1]]);
  }
  if (!spots.length) {
    const q = uvOf(...(o.pool?.[0] || O));
    spots.push([q[0], q[1], q[2], 1, q[0], q[0], q[1]]);
  }
  const long = (q, r, { lean = 0, soft = 0.02, limbs = 0.25, stop = null, from = null, k = 1 } = {}) => {
    if (!q) return;
    const [u, v] = q;
    placed.push(u);
    const v0 = from ?? v - 8,
      v1 = stop ?? v + 8;
    if (v1 - v0 < 0.2) return;
    trunk(u + lean * (v0 - v), v0, v1, r, {
      lean,
      soft,
      limbs,
      taper: stop != null ? 0.4 : 0.15,
      wob: 0.012,
      tip: stop != null,
      k,
    });
  };
  const cross = o.cross ?? 1;
  const CR = o.clear ?? 0.3;
  const us = spots.map((s) => s[0] * sg),
    ends = spots.flatMap((s) => [s[4] * sg, s[5] * sg]),
    sF = Math.max(...ends) * sg,
    sB = Math.min(...ends) * sg;
  const vF = spots[us.indexOf(Math.max(...us))][1],
    vB = spots[us.indexOf(Math.min(...us))][1];
  const hero = order.find((v) => !v.wide);
  const woody = views.some((v) => v.wood);
  let wB = sB * sg,
    wV = vB;
  for (const p of o.walk || []) {
    const q = uvOf(p[0], ground(p[0], p[2]), p[2]);
    if (q[0] * sg < wB) {
      wB = q[0] * sg;
      wV = q[1];
    }
  }
  wB = Math.max(wB, sB * sg - 3) * sg;
  if (hero && woody) {
    long([sF + sg * 1.1, vF], 0.22, { lean: 0.12 * sg, limbs: 0.5, soft: 0.03, lim: null });
    long([wB - sg * 1.05, wV], 0.26, { lean: -0.1 * sg, limbs: 0.8, soft: 0.03 });
    long([wB - sg * 3.2, wV], 0.34, { lean: 0.08, limbs: 0.5, soft: 0.05 });
  } else if (hero) {
    const qb = hero.hit(0.6, 0.995),
      room = qb ? clamp((qb[0] - sF) * sg, 0.3, 6) : 1.5;
    const k = clamp(room / 1.6, 0.6, 1.6);
    long([sF + sg * Math.max(room * 0.95, CR + 0.9), vF], 0.26 * k, { lean: 0.07, limbs: 0.8, soft: 0.03 });
    long([sF + sg * Math.max(CR + 0.25, room * 0.4), vF - 1.5], 0.11 * k, { stop: vF - 0.25, lean: -0.1, limbs: 0.8 });
    long([sB - sg * (CR + 0.9), vB], 0.2, { lean: -0.1 * sg, limbs: 0.8, soft: 0.03 });
    long([sB - sg * (CR + 3.6), vB], 0.34, { lean: 0.08, limbs: 0.5, soft: 0.05 });
  }
  const MORE = [[0.5, 0.7, 0.18, 0.12]];
  const WIDE = [
    [0.6, 0.8, 0.4, 0.1],
    [0.3, -0.06, 0.3, -0.1],
  ];
  for (const v of order) {
    if (v === hero || v.wood) continue;
    const fy = clamp(v.fox[1], 0.4, 0.95);
    for (const [x, y, r, lean] of v.wide ? WIDE : MORE) {
      const sy = y > 0 ? fy + (0.995 - fy) * y : fy + y;
      const q = v.hit(x, sy);
      if (!q) continue;
      if (!free(q[0], r * 2 + (v.wide ? 1.5 : 0.8))) continue;
      if (inBand(q[0])) {
        long(q, r, { lean, stop: loAt(q[0]) - 0.3, limbs: 0.6 });
        continue;
      }
      long(q, r, { lean, limbs: 0.7, soft: 0.04 });
    }
  }
  const cast = (u, v, r, lean, dist, stop = null) => {
    const seg = 24,
      a = v - 2,
      b = stop ?? v + 4;
    placed.push(u);
    let px = u + lean * (a - v),
      py = a;
    for (let i = 1; i <= seg; i++) {
      const y = a + ((b - a) * i) / seg,
        x = u + lean * (y - v) + (vnoise(y * 0.6 + u * 3, 1.7) - 0.5) * 0.05;
      const soft = clamp((dist + (y - v) / Math.max(L[1], 0.05)) * 0.0025, 0.02, 0.08),
        rr = (yy) =>
          r *
          (1 - (0.3 * (yy - a)) / (b - a)) *
          (stop != null ? clamp((b - yy) / 0.25, 0.3, 1) : 1) *
          (0.93 + 0.14 * vnoise(yy * 3 + u, 4.4));
      stroke(px, py, x, y, rr(py), rr(y), soft, 1);
      px = x;
      py = y;
    }
  };
  if (woody) {
    let reach = 1;
    for (const v of views)
      if (v.wood) {
        const q = v.hit(0.5, 0.995);
        if (q) reach = Math.max(reach, (q[0] - sF) * sg);
      }
    reach = clamp(reach, 1.6, 4);
    cast(sF + sg * Math.max(2.2, reach * 0.95), vF, 0.32, 0.15 * sg, 16);
    cast(wB - sg * 2.1, wV, 0.3, 0.15 * sg, 14, wV + 0.15);
  }
  mass(F0 + sg * 6, vf + 0.5, 3, 7, 1, 0.1, 0.5);
  for (let d = 4; d < 80; d += 5 + R() * 6) {
    const u = F0 + sg * d;
    if (u < CM.u0 || u > CM.u1) break;
    if (free(u, 2)) long([u, vf], 0.2 + R() * 0.25, { lean: (R() - 0.5) * 0.3, soft: 0.05, limbs: 0.6 });
  }
  const lanes = [];
  {
    let d = 5.0,
      n = 0;
    while (d < 140) {
      const far = ss(0, 50, d);
      const gap = (5.0 + R() * 5) * (1 + far * 1.5);
      lanes.push([F1 - sg * (d + gap / 2 + 0.2), gap / 2, 1 - 0.2 * far]);
      d += gap + 0.3;
      const cnt = 1 + Math.floor(R() * 2 + far * 1.5),
        g0 = d;
      for (let c = 0; c < cnt; c++) {
        const r = (0.2 + R() * R() * 0.3) * (1 + far * 1.2);
        trunk(F1 - sg * d, -16, 20, r, {
          lean: (R() - 0.5) * 0.25,
          soft: 0.04 + far * 0.07,
          limbs: 0.5 - far * 0.3,
          taper: 0.25,
          fork: R() < 0.3 ? 0.4 + R() * 0.2 : 0,
        });
        d += (0.4 + R() * 0.6) * (1 + far * 1.5);
      }
      if (n % 2 === 1)
        mass(F1 - (sg * (d + g0)) / 2, vr - 3 + R() * 4, (d - g0) * 0.6 + 1 + far * 2, 2.5 + R() * 3, 0.97, 0.1, 0.6);
      n++;
    }
  }
  const opens = spots.map((s) => [(s[4] + s[5]) / 2, s[6], Math.max(CR, 0.3) + 0.35 + (s[5] - s[4]) / 2, 1.0]);
  for (const v of views)
    if (v.wide) {
      const q = uvOf(v.fox3[0], ground(v.fox3[0], v.fox3[2]), v.fox3[2]);
      opens.push([q[0], q[1], 0.7, 0.85]);
    }
  for (const p of o.walk || []) {
    const g = ground(p[0], p[2]),
      q = uvOf(p[0], g, p[2]);
    opens.push([q[0], q[1], 0.6, 0.95]);
  }
  for (const p of o.arc || []) {
    const q = uvOf(p[0], p[1], p[2]);
    opens.push([q[0], q[1] - 0.4, 0.6, 1.0]);
  }
  for (const [cu, cv, ru, up] of opens) {
    const rv = 0.12;
    const i0 = clamp(Math.floor(iu(cu - ru * 1.6)), 0, NU - 1),
      i1 = clamp(Math.ceil(iu(cu + ru * 1.6)), 0, NU - 1);
    const j0 = clamp(Math.floor(iv(cv - 0.3)), 0, NV - 1),
      j1 = clamp(Math.ceil(iv(cv + up * 1.4)), 0, NV - 1);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const x = (U[i] - cu) / ru,
          y0 = V[j] - cv,
          y = y0 < 0 ? y0 / rv : Math.max(y0 - up * 0.7, 0) / (up * 0.4);
        const e = Math.hypot(x, y) + (vnoise(U[i] * 4 + 5, V[j] * 12) - 0.5) * 0.2;
        const c = 1 - ss(0.95, 1.2, e);
        const q = at(i, j);
        if (c > 0) T[q] += (1 - T[q]) * c;
      }
  }
  const G = new Float32Array(NU * NV),
    B1 = new Float32Array(NU * NV);
  const gap = (A, cu, cv, ru, rv, k, soft) => {
    const i0 = clamp(Math.floor(iu(cu - ru * 1.5)), 0, NU - 1),
      i1 = clamp(Math.ceil(iu(cu + ru * 1.5)), 0, NU - 1);
    const j0 = clamp(Math.floor(iv(cv - rv * 1.5)), 0, NV - 1),
      j1 = clamp(Math.ceil(iv(cv + rv * 1.5)), 0, NV - 1);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const x = (U[i] - cu) / ru,
          y = (V[j] - cv) / rv;
        const e = Math.hypot(x, y) + (vnoise(U[i] * 0.9 + 3, V[j] * 1.6 + 7) - 0.5) * 0.3;
        const g = k * (1 - ss(1 - soft, 1.05, e)),
          q = at(i, j);
        if (g > A[q]) A[q] = g;
      }
  };
  const woodV = views.filter((v) => v.wood);
  let wx = 0,
    wz = 0;
  let ox = 0,
    oz = 0;
  for (const v of woodV) {
    const dx = v.cam.target[0] - v.cam.position[0],
      dz = v.cam.target[2] - v.cam.position[2],
      l = Math.hypot(dx, dz) || 1;
    wx += dx / l;
    wz += dz / l;
    ox += v.fox3[0] / woodV.length;
    oz += v.fox3[2] / woodV.length;
  }
  if (!woodV.length) {
    wx = -ax[0] * sg;
    wz = -ax[2] * sg;
    ox = O[0];
    oz = O[2];
  }
  {
    const l = Math.hypot(wx, wz) || 1;
    wx /= l;
    wz /= l;
  }
  const across = (d, h) => {
    const qs = (woodV.length ? woodV : [null]).map((v) => {
      let x = ox + wx * d,
        z = oz + wz * d;
      if (v) {
        const dx = v.cam.target[0] - v.cam.position[0],
          dz = v.cam.target[2] - v.cam.position[2],
          l = Math.hypot(dx, dz) || 1;
        x = v.fox3[0] + (dx / l) * d;
        z = v.fox3[2] + (dz / l) * d;
      }
      return uvOf(x, ground(x, z) + h, z);
    });
    const us = qs.map((q) => q[0]),
      vs = qs.map((q) => q[1]);
    return {
      u: (Math.min(...us) + Math.max(...us)) / 2,
      w: (Math.max(...us) - Math.min(...us)) / 2,
      v: vs.reduce((a, b) => a + b) / vs.length,
      s: (Math.max(...vs) - Math.min(...vs)) / 2,
    };
  };
  const A0 = across(32, 0),
    span = A0.w + 5;
  const broad = [];
  for (const [h, rv, k] of [
    [0.15, 0.24, 0.8],
    [0.7, 0.12, 0.6],
    [1.3, 0.32, 1],
    [2.15, 0.14, 0.75],
    [2.9, 0.3, 0.95],
    [3.9, 0.18, 0.7],
  ]) {
    gap(B1, A0.u, A0.v + h, span, rv, k, 0.6);
    broad.push([A0.u, A0.v + h, span, rv]);
  }
  for (const [d, h, ru, rv, k] of [
    [13, 0.0, 2.4, 0.3, 1],
    [20, 0.5, 2.5, 0.9, 0.9],
    [50, 0.6, 5, 1.3, 1],
    [75, 0.8, 7, 1.6, 0.9],
    [105, 1.0, 9, 2.0, 0.8],
  ]) {
    const a = across(d, h);
    gap(B1, a.u, a.v, ru + a.w, rv + a.s * 0.4, k, 0.6);
  }
  for (let n = 0; n < 12; n++)
    gap(G, A0.u + (R() - 0.5) * span, A0.v + 0.1 + R() * 4.4, 2 + R() * 4, 0.05 + R() * 0.05, 0.2 + R() * 0.25, 0.8);
  for (let n = 0; n < 24; n++) {
    const d = 44 + R() * 60,
      a = across(d, 0.4 + R() * 4.0),
      sc = 1 + d / 60;
    gap(G, a.u + (R() - 0.5) * (a.w * 2 + 6), a.v, (2 + R() * 3) * sc, (0.1 + R() * 0.2) * sc, 0.3 + R() * 0.4, 0.8);
  }
  // The real trees standing up-sun of the wood break each opening: their trunks cut it and their crowns thin it.
  const K = new Float32Array(NU * NV).fill(1);
  const al0 = uvOf(ox + wx * 32, ground(ox + wx * 32, oz + wz * 32), oz + wz * 32)[2];
  let breakers = 0;
  for (const t of o.trees || []) {
    const th = t.h || 12;
    if (th < 6) continue;
    const g0 = ground(t.x, t.z),
      a = uvOf(t.x, g0, t.z),
      b = uvOf(t.x, g0 + th, t.z);
    const ahead = a[2] - al0;
    if (ahead < 12 || ahead > 90 || a[0] < CM.u0 || a[0] > CM.u1) continue;
    const dense = clamp(t.dense ?? 0.3),
      cr = clamp((t.crownR || th * 0.2) * 0.6, 0.8, 3.5),
      tr = Math.max(t.r || 0.15, 0.12) + ahead * 0.004;
    const wgt = 1 - ss(50, 90, ahead),
      c0 = a[1] + (b[1] - a[1]) * 0.3;
    breakers++;
    const i0 = clamp(Math.floor(iu(a[0] - cr * 1.3)), 0, NU - 1),
      i1 = clamp(Math.ceil(iu(a[0] + cr * 1.3)), 0, NU - 1);
    const j0 = clamp(Math.floor(iv(a[1])), 0, NV - 1),
      j1 = clamp(Math.ceil(iv(b[1])), 0, NV - 1);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const q = at(i, j);
        if (B1[q] <= 0 && G[q] <= 0) continue;
        const x = Math.abs(U[i] - a[0]),
          y = (V[j] - c0) / Math.max(b[1] - c0, 0.5);
        let occ = (1 - ss(tr * 0.6, tr * 1.6, x)) * 0.7;
        if (y > 0) {
          const e = Math.hypot(x / cr, (y - 0.5) / 0.55);
          occ = Math.max(
            occ,
            (1 - ss(0.5, 1.1, e)) * (0.25 + 0.5 * dense) * (0.4 + 0.9 * vnoise(U[i] * 1.3 + t.x, V[j] * 5 + t.z)),
          );
        }
        K[q] *= 1 - clamp(occ) * wgt;
      }
  }
  for (let i = 0; i < NU; i++)
    for (let j = 0; j < NV; j++) {
      const q = at(i, j);
      if (B1[q] <= 0 && G[q] <= 0) continue;
      const u = U[i],
        v = V[j];
      const n1 = vnoise(u * 0.5 + 11, v * 4.5 + 5),
        n2 = vnoise(u * 1.7 + 3, v * 11 + 1);
      const lace = 0.7 + 0.3 * ss(0.3, 0.6, n1 * 0.65 + n2 * 0.35);
      const kept = 0.7 + 0.3 * K[q];
      G[q] = Math.max(B1[q] * lace, G[q]) * kept;
      if (B1[q] > 0) T[q] += (1 - T[q]) * 0.8 * B1[q];
    }
  const out = new Float32Array(NU * NV * 4);
  const laneAt = new Float32Array(NU);
  for (let i = 0; i < NU; i++) {
    const u = U[i],
      back = (F1 - u) * sg,
      front = (u - F0) * sg;
    let g = (1 - ss(0.8, 1.8, back)) * (1 - ss(3.5, 6, front));
    for (const [c, w, k] of lanes) {
      const d = Math.abs(u - c) - w;
      if (d < 1.5) g = Math.max(g, k * (1 - ss(0.1, 0.5 + w * 0.4, d)));
    }
    laneAt[i] = g;
  }
  const S = new Float32Array(T.length);
  for (let i = 0; i < NU; i++)
    for (let j = 0; j < NV; j++) {
      let a = 0;
      for (let d = -3; d <= 3; d++) a += T[at(clamp(i + d, 0, NU - 1), j)];
      S[at(i, j)] = a / 7;
    }
  for (let i = 0; i < NU; i++) {
    const u = U[i],
      eu = ss(0, 0.04, Math.min(i / NU, 1 - i / NU));
    for (let j = 0; j < NV; j++) {
      const v = V[j],
        q = at(i, j);
      let sm = 0;
      for (let d = -3; d <= 3; d++) sm += S[at(i, clamp(j + d, 0, NV - 1))];
      sm /= 7;
      const edge = eu * ss(0, 0.04, Math.min(j / NV, 1 - j / NV));
      const b = G[q];
      const br = 0.8 + 0.2 * ss(0.35, 0.6, vnoise(u * 0.5 + 9, v * 0.6));
      const g = laneAt[i] * (inBand(u) ? 1 : br) * (1 - ss(12, 17, v));
      out[q * 4] = 1 + (T[q] - 1) * edge;
      out[q * 4 + 1] = g * edge;
      out[q * 4 + 2] = b * edge;
      out[q * 4 + 3] = 1 + (sm - 1) * edge;
    }
  }
  const sample = (u, v) => {
    const i = clamp(Math.floor(iu(u)), 0, NU - 1),
      j = clamp(Math.floor(iv(v)), 0, NV - 1),
      q = at(i, j) * 4;
    return [out[q], out[q + 1], out[q + 2], out[q + 3]];
  };
  return {
    data: out,
    sample,
    info: {
      spots: spots.map((s) => s.slice(0, 3).map((v) => +v.toFixed(2))),
      uMin,
      uMax,
      p0,
      p1,
      sg,
      lanes: lanes.length,
      placed: placed.length,
      breakers,
      broad: broad.map((b) => b.map((v) => +v.toFixed(1))),
      wood: [ox, oz, wx, wz],
    },
  };
}
