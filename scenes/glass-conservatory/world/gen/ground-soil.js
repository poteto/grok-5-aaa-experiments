import { L, groundH, pathSD, poolSD, moisture, traffic, FONT, COLUMNS } from '../layout.js';
import { Mesh, MATS } from './kit.js';
import { clamp, mix, ss, fbm, noise, shade, toF } from './ground-util.js';
import { Cover } from './ground-pave.js';
export function shadeAmt(x, z) {
  return clamp(
    0.15 +
      0.5 * ss(-2, -5, x) +
      (z < -9.5 ? 0.3 : 0) +
      0.45 * ss(3, 0.8, Math.hypot(x - FONT.pier[0], z - FONT.pier[1])) +
      0.3 * ss(1.5, 0.3, poolSD(x, z)) +
      0.4 * (noise(x * 0.6, z * 0.6, 91) - 0.5),
    0,
    1,
  );
}
export function soilPaint(m, x, y, z, mo, wd, pd, under) {
  const n = fbm(x * 1.7, z * 1.7, 101, 3),
    n2 = noise(x * 6.5, z * 6.5, 102),
    big = fbm(x * 0.7 + 4, z * 0.7, 103, 3);
  const wet = clamp(ss(0.4, 0.95, mo) * 0.5 + ss(0.9, 0.2, wd) * 0.35 + ss(-0.1, -0.22, y), 0, 1);
  const k = mix(1.25, 0.9, ss(0.3, 0.95, mo)) * (0.8 + 0.4 * n) * (0.92 + 0.16 * n2);
  let r = 0.058 * k,
    g = 0.043 * k,
    b = 0.031 * k;
  const lm = ss(0.55, 0.68, big) * (1 - wet * 0.7);
  r *= 1 + 0.25 * lm;
  g *= 1 + 0.12 * lm;
  let moss =
    ss(0.6, 0.72, 1.2 * (fbm(x * 1.1 + 9, z * 1.1, 104, 4) - 0.5) + 0.48 + 0.25 * shadeAmt(x, z) + 0.2 * (mo - 0.6)) *
    ss(0.12, 0.35, wd) *
    ss(0.3, 0.6, shadeAmt(x, z));
  if (wd < 0.35) {
    const s = ss(0.05, -0.7, wd),
      mud = ss(0.02, -0.12, y),
      v = 0.8 + 0.4 * n;
    r = mix(r, mix(0.05, 0.09, s) * v, mud);
    g = mix(g, mix(0.041, 0.08, s) * v, mud);
    b = mix(b, mix(0.029, 0.056, s) * v, mud);
    moss = mix(moss, 0.55 * ss(0.45, 0.65, n) * (1 - s * 0.6), mud);
  }
  let ao = 1;
  const wing = z < -9.25;
  const wall = Math.min(
    x - L.x0,
    (wing ? L.wx1 : L.x1) - x,
    wing ? Math.min(z - L.wz0, L.wz1 - z) : Math.min(z - L.z0, L.z1 - z),
  );
  if (!(Math.abs(x - L.archX) < L.archHW && z < -8 && z > -10.5)) ao *= mix(0.72, 1, ss(0, 0.5, wall));
  for (const c of COLUMNS) ao *= mix(0.55, 1, ss(0.1, 0.5, Math.hypot(x - c[0], z - c[1])));
  const fp = toF(x, z);
  ao *= mix(0.5, 1, ss(0, 0.7, Math.max(Math.abs(fp.x) - 0.7, Math.abs(fp.z - 0.05) - 0.5)));
  const apron =
    Math.abs(fp.x) < 1.3 && fp.z > 0.3 && fp.z < 1.2
      ? (1 - ss(0.9, 1.3, Math.abs(fp.x))) * ss(1.2, 0.8, fp.z) * ss(-0.25, -0.1, y)
      : 0;
  moss = Math.max(moss, apron * (0.6 + 0.5 * n));
  ao *= 1 - 0.2 * apron;
  if (under) {
    const outer = ss(-0.4, -0.02, pd);
    moss = clamp(outer * 1.5 * (0.5 + mo) * ss(0.36, 0.58, n), 0, 1) * (1 - 0.8 * traffic(x, z));
    r *= 0.8;
    g *= 0.8;
    b *= 0.8;
    ao = 0.7;
  }
  const gM = moss * 0.3,
    v = 0.8 + 0.5 * n2;
  shade(
    m,
    mix(r, 0.036 * v, gM),
    mix(g, 0.068 * v, gM),
    mix(b, 0.018, gM),
    ao,
    0,
    clamp(moss, 0, 1),
    wet * (1 - 0.6 * apron),
    0.5,
  );
}
function soilGrid(m, cover, mask, x0, x1, z0, z1, cell, buried = false) {
  const nx = Math.round((x1 - x0) / cell),
    nz = Math.round((z1 - z0) / cell),
    W = nx + 1,
    H = nz + 1,
    dx = (x1 - x0) / nx,
    dz = (z1 - z0) / nz;
  const ys = new Float32Array(W * H),
    b0 = m.n,
    i0 = m.ni,
    shore = !buried && cell < 0.1;
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      let x = x0 + i * dx,
        z = z0 + j * dz,
        wd = poolSD(x, z),
        h = buried ? -0.035 : groundH(x, z);
      if (shore && wd > 0.04 && wd < 0.25 && Math.abs(h - L.water) < 0.07) {
        const e = 0.015,
          gx = (groundH(x + e, z) - h) / e,
          gz = (groundH(x, z + e) - h) / e,
          g2 = gx * gx + gz * gz;
        if (g2 > 0.1 && g2 < 20) {
          const t = (L.water - h) / g2,
            ox = gx * t,
            oz = gz * t;
          if (Math.abs(ox) < dx * 0.5 && Math.abs(oz) < dz * 0.5) {
            const h2 = groundH(x + ox, z + oz);
            if (Math.abs(h2 - L.water) < 0.02) {
              x += ox;
              z += oz;
              h = h2;
              wd = poolSD(x, z);
            }
          }
        }
      }
      const pd = pathSD(x, z);
      let under = buried;
      if (!buried) {
        let cv = -9;
        const r = cell * 0.6;
        if (pd < 0.6 && wd > -0.3) {
          cv = cover.near(x, z, r);
          if (cv < -8) cv = cover.near(x, z, r * 0.45);
        }
        if (cv > -8 || (pd < -0.15 && wd > 0.3)) {
          const u = cv > -8 ? Math.min(-0.03, cv - 0.024) : -0.03;
          under = true;
          h = wd > 0.3 ? u : Math.min(h, u);
        } else if (pd < 0.8 && (mask.at(x, z) > -8 || mask.near(x, z, 0.03) > -8)) h = Math.min(h, -0.03);
        else if (pd < 0.08 && wd > 0.4) h = mix(Math.min(h, -0.01), h, ss(-0.04, 0.08, pd));
        else if (wd > 0.4 && shore) h += micro(x, z);
      }
      soilPaint(m, x, h, z, moisture(x, z), wd, pd, under);
      ys[j * W + i] = h;
      m.v(x, h, z, 0, 1, 0, x, z);
    }
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const q = j * W + i,
        a = b0 + q,
        b = a + 1,
        c = a + W + 1,
        d = a + W;
      if (Math.abs(ys[q] - ys[q + W + 1]) < Math.abs(ys[q + 1] - ys[q + W])) {
        m.tri(a, d, c);
        m.tri(a, c, b);
      } else {
        m.tri(a, d, b);
        m.tri(b, d, c);
      }
    }
  m.smooth(b0, i0);
  return (x, z) => {
    const u = clamp((x - x0) / dx, 0, nx - 1e-4),
      v = clamp((z - z0) / dz, 0, nz - 1e-4),
      i = u | 0,
      j = v | 0,
      q = j * W + i,
      fu = u - i,
      fv = v - j;
    const bl = (f) => mix(mix(f(q), f(q + 1), fu), mix(f(q + W), f(q + W + 1), fu), fv);
    return {
      h: bl((k) => ys[k]),
      n: [0, 1, 2].map((a) => bl((k) => m.d[(b0 + k) * 20 + 3 + a])),
      micro: shore ? micro(x, z) : 0,
    };
  };
}
const micro = (x, z) => (noise(x * 6, z * 6, 111) - 0.5) * 0.016;
const NV = 7;
function marginRuns(pave) {
  const { cover, frame: F, edging, cope, heights } = pave,
    runs = [],
    mask = new Cover(0.05);
  for (const side of [-1, 1]) {
    const cols = [];
    let t = 0.2;
    while (t < F.len + 0.3) {
      const c = F.at(t, 0),
        tt = t;
      t += c[1] < -9.5 ? 0.12 : c[1] > 2 ? 0.035 : 0.05;
      let u = -1,
        top = 0;
      if (c[1] < 9.0 && !(c[1] < -8.75 && c[1] > -9.7) && !(side < 0 && tt > cope.t0 - 0.05 && tt < cope.t1 + 0.05)) {
        const pd0 = pathSD(c[0], c[1]);
        let s = Math.max(0.1, -pd0 - 0.3),
          miss = 0;
        for (; s < 2.0 && miss < 0.1; s += 0.0125) {
          const p = F.at(tt, s * side),
            v = cover.at(p[0], p[1]);
          if (v > -8 && v < 0.1) {
            u = s + 0.006;
            top = v;
            miss = 0;
            if (heights) {
              const hv = heights.at(p[0], p[1]);
              if (hv > v) top = mix(v, hv, 0.5);
            }
          } else if (u > 0 || s > -pd0 + 0.2) miss += 0.0125;
        }
        if (u > 0) {
          const p = F.at(tt, (u + 0.1) * side);
          if (poolSD(p[0], p[1]) < 0.5 || p[1] > 9.0 || (p[1] < -8.86 && p[1] > -9.62) || p[0] < L.x0 + 0.2) u = -1;
        }
      }
      cols.push(u > 0 ? { t: tt, u, top, on: edging.some((e) => e[2] === side && tt > e[0] && tt < e[1]) } : null);
    }
    cols.push(null);
    let R = [];
    for (const c of cols) {
      if (c) {
        R.push(c);
        continue;
      }
      if (R.length > 8) {
        const n = R.length,
          g = (i) => R[clamp(i, 0, n - 1)],
          wide = R[0].t > 20 ? 0.32 : 0.27,
          out = [];
        for (let i = 0; i < n; i++) {
          const { t, u, top, on } = R[i];
          let um = u,
            ua = 0,
            l = u,
            r = u;
          for (let k = -5; k <= 5; k++) {
            ua += g(i + k).u / 11;
            um = Math.max(um, g(i + k).u);
          }
          for (let k = 1; k <= 3; k++) {
            l = Math.max(l, g(i - k).u);
            r = Math.max(r, g(i + k).u);
          }
          const ue = Math.min(ua + 0.2, Math.max(u, Math.min(l, r))),
            along = Math.min(t - R[0].t, R[n - 1].t - t);
          const p0 = F.at(t, ue * side),
            drift = on
              ? 0
              : ss(
                  0.5,
                  0.72,
                  fbm(p0[0] * 1.3, p0[1] * 1.3, 121, 2) +
                    (p0[1] > -5 ? 0.13 + 0.2 * (noise(p0[0] * 4, p0[1] * 4, 123) - 0.5) : 0) +
                    0.15 * (noise(p0[0] * 9, p0[1] * 9, 122) - 0.5),
                );
          const reach = 0.015 + (p0[1] > -5 ? 0.15 : 0.1) * drift,
            uo = um + wide * 0.8;
          const us = [
            uo + (wide > 0.3 ? 0.22 : 0.14),
            uo + (wide > 0.3 ? 0.1 : 0.03),
            mix(ue, uo, 0.68),
            mix(ue, uo, 0.36),
            ue + 0.035,
            ue + 0.004,
            ue - reach * 0.6,
            ue - reach - 0.012,
          ];
          out.push({
            pts: us.map((v) => F.at(t, v * side)),
            top,
            drift,
            fade: ss(0.02, 0.25, along),
            deep: along > 0.25,
            mo: moisture(p0[0], p0[1]),
            wd: poolSD(p0[0], p0[1]),
          });
        }
        for (let i = 0; i < n - 1; i++)
          if (out[i].deep && out[i + 1].deep)
            mask.fill([out[i].pts[2], out[i + 1].pts[2], out[i + 1].pts[6], out[i].pts[6]], 0);
        runs.push({ side, out });
      }
      R = [];
    }
  }
  return { runs, mask };
}
function emitMargin(m, runs, surf) {
  for (const { side, out } of runs) {
    const b0 = m.n,
      i0 = m.ni,
      n = out.length,
      keepN = [];
    for (const c of out) {
      const { pts, top, drift, fade } = c,
        d = fade * ss(0.15, 0.6, drift),
        lip = top - 0.012 + 0.006 * fade + 0.022 * d;
      for (let k = 0; k <= NV; k++) {
        const [x, z] = pts[k],
          s = surf(x, z),
          G = Math.max(groundH(x, z), -0.005) + s.micro;
        let y = [
          s.h - 0.02,
          s.h + 0.004,
          Math.max(G, s.h) + 0.004,
          mix(G, lip, 0.15) + 0.003,
          mix(G, lip, 0.75),
          lip,
          mix(top - 0.03, top + 0.009, d),
          top - 0.035,
        ][k];
        if (k >= 2 && k <= 4) y = mix(Math.min(s.h, G) - 0.01, y, fade);
        if (k === 1) y -= (1 - fade) * 0.015;
        soilPaint(m, x, y, z, c.mo, c.wd, 0.1, false);
        m.ao *= k >= 6 ? 0.88 : 1;
        if (z > -5 && k >= 4) {
          const du = [0, 0, 0, 0, 0.04, 0.15, 0.4, 0.6][k];
          for (let q = 0; q < 3; q++) m.C[q] = mix(m.C[q], [0.13, 0.11, 0.085][q], du);
        }
        m.v(x, y, z, 0, 1, 0, x, z);
        keepN.push(s.n);
      }
    }
    for (let i = 0; i < n - 1; i++)
      for (let k = 0; k < NV; k++) {
        const a = b0 + i * (NV + 1) + k,
          b = a + NV + 1;
        if (side > 0) m.quad(a, b, b + 1, a + 1);
        else m.quad(a, a + 1, b + 1, b);
      }
    m.smooth(b0, i0);
    for (let q = 0; q < keepN.length; q++) {
      const k = q % (NV + 1),
        w = [1, 1, 0.6, 0.2][k] || 0;
      if (!w) continue;
      const o = (b0 + q) * 20 + 3,
        D = m.d;
      for (let a = 0; a < 3; a++) D[o + a] = mix(D[o + a], keepN[q][a], w);
      const l = Math.hypot(D[o], D[o + 1], D[o + 2]) || 1;
      for (let a = 0; a < 3; a++) D[o + a] /= l;
    }
  }
}
export function buildSoil(parts, pave) {
  const m = parts.get('soil'),
    cover = pave.cover,
    mg = marginRuns(pave);
  const main = soilGrid(m, cover, mg.mask, L.x0 - 0.05, L.x1 + 0.05, L.z0 - 0.05, L.z1 + 0.05, 0.09);
  soilGrid(
    m,
    cover,
    mg.mask,
    L.archX - L.archHW - 0.05,
    L.archX + L.archHW + 0.05,
    L.wz1 - 0.08,
    L.z0 + 0.08,
    0.15,
    true,
  );
  const wing = soilGrid(m, cover, mg.mask, L.wx0 - 0.05, L.wx1 + 0.05, L.wz0 - 0.05, L.wz1 + 0.05, 0.15);
  emitMargin(m, mg.runs, (x, z) => (z < -9.25 ? wing : main)(x, z));
}
export function buildPoolWater() {
  const m = new Mesh(2048);
  m.col = MATS.water;
  const cell = 0.15,
    x0 = -3.4,
    z0 = -3.85,
    nx = 36,
    nz = 48,
    W = nx + 1;
  const sd = new Float32Array(W * (nz + 1)),
    id = new Int32Array(W * (nz + 1)).fill(-1);
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) sd[j * W + i] = poolSD(x0 + i * cell, z0 + j * cell);
  const V = (q) => {
    if (id[q] < 0) {
      const x = x0 + (q % W) * cell,
        z = z0 + ((q / W) | 0) * cell;
      m.ex = [Math.max(0, L.water - groundH(x, z)), 0, 0, 0];
      id[q] = m.v(x, L.water, z, 0, 1, 0, x, z);
    }
    return id[q];
  };
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const q = j * W + i;
      if (Math.min(sd[q], sd[q + 1], sd[q + W], sd[q + W + 1]) < 0.25) m.quad(V(q), V(q + W), V(q + W + 1), V(q + 1));
    }
  return { name: 'ground-pool', mat: 'water', geometry: m.build(), castShadow: false };
}
