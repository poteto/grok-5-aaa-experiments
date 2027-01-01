import {
  G,
  MAT,
  TAU,
  clamp,
  mix,
  T,
  cat,
  rotY,
  cbox,
  hexa,
  beam,
  rod,
  sweep,
  rectSec,
  extrude,
  quad4,
  grid,
  poly,
} from './kit.js';
import { S, split } from './stone.js';
import { LAYOUT as L } from '../../../teams/geometry/share.js';

export const seg = (n, min = 4) => Math.max(min, Math.round(n * Math.sqrt(S.lod)));
export function exposure(a) {
  const [wx, wz] = L.wind;
  return 0.5 - (0.5 * (Math.cos(a) * wx + Math.sin(a) * wz)) / Math.hypot(wx, wz);
}
export const expN = (nx, nz) => exposure(Math.atan2(nz, nx));

const tone = (R, k = 1) => {
  const t = (0.95 + R() * 0.1) * k;
  return [t, t, t * 0.99];
};
export function stoneBox(g, R, x0, y0, z0, x1, y1, z1, ch = 0.025, mat = MAT.DRESSED, tint) {
  g.set(mat, { seed: R(), wear: 0.3 + R() * 0.2, tint: tint ?? tone(R, mat === MAT.DRESSED ? 0.86 : 1) });
  cbox(g, x0, y0, z0, x1, y1, z1, ch, 16);
}
export function vouss(g, R, cx, cy, r0, r1, a0, a1, z0, z1, mat = MAT.DRESSED) {
  g.set(mat, { seed: R(), wear: 0.4, tint: tone(R, mat === MAT.DRESSED ? 0.86 : 1) });
  const gap = 0.007 / r0;
  a0 += gap;
  a1 -= gap;
  const P = (r, a, z) => [cx + Math.cos(a) * r, cy + Math.sin(a) * r, z];
  hexa(
    g,
    [
      P(r1, a1, z0),
      P(r1, a0, z0),
      P(r0, a1, z0),
      P(r0, a0, z0),
      P(r1, a1, z1),
      P(r1, a0, z1),
      P(r0, a1, z1),
      P(r0, a0, z1),
    ],
    0.02,
    16,
  );
}

export function sideProfile(g, prof, x0, x1, ch = 0) {
  g.push(rotY(-Math.PI / 2));
  extrude(g, prof, -x1, -x0, { ch });
  g.pop();
}

export function rivetAt(g, x, y, z, r = 0.018) {
  const b = g.nv;
  g.v(x, y, z + r * 0.8, 0, 0, 1);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    g.v(x + Math.cos(a) * r * 1.3, y + Math.sin(a) * r * 1.3, z, Math.cos(a), Math.sin(a), 0.4);
  }
  for (let i = 0; i < 5; i++) g.tri(b, b + 1 + i, b + 1 + ((i + 1) % 5));
}

export function sink(g, from, depth, k = 0.55) {
  for (let i = from; i < g.nv; i++) {
    const m = g.u[i * 8 + 6] & 255;
    if (m === MAT.WINDOW || m === MAT.LENS) continue;
    const f = 1 - k * clamp(-g.f[i * 8 + 2] / depth);
    g.u[i * 8 + 7] = ((g.u[i * 8 + 7] & 0xffffff) | (((g.u[i * 8 + 7] >>> 24) * f) << 24)) >>> 0;
  }
}

export function bay(gOut, R, o) {
  const g = new G(4096);
  const {
    W,
    H,
    w,
    h,
    sill = 0.3,
    depth = 0.9,
    arch = true,
    kind = 'dark',
    proud = 0.05,
    back = 0.6,
    mat = MAT.DRESSED,
    lit = false,
  } = o;
  const hw = w / 2,
    HW = W / 2,
    ring = Math.min(o.ring ?? 0.32, HW - hw),
    rise = arch ? (o.rise ?? hw) : 0,
    e = 0.007;
  const ys = sill + h - rise,
    rr = arch ? (hw * hw + rise * rise) / (2 * rise) : 0,
    cy = sill + h - rr,
    spread = arch ? Math.asin(Math.min(1, hw / rr)) : 0;
  const topY = (x) => (arch ? cy + Math.sqrt(Math.max(0, rr * rr - x * x)) : ys);
  const isDoor = kind === 'door' || kind === 'irondoor';
  const fillMat = o.fill ?? MAT.GRANITE,
    zf0 = o.fillZ ?? 0.01;
  const zb = -depth - 0.25;
  const run = (x0, x1, y0, y1, z = zf0, m = fillMat) => {
    if (x1 - x0 < 0.04 || y1 - y0 < 0.04) return;
    let x = x0;
    for (const l of split(R, x1 - x0, 1.1, 0.2)) {
      stoneBox(g, R, x + e, y0 + e, -back, x + l - e, y1 - e, z + (R() - 0.5) * 0.01, 0.025, m);
      x += l;
    }
  };
  if (!o.fillOnly) surround();
  function surround() {
    g.set(MAT.MORTAR, { cavity: 0.6, ao: 0.7, tint: [1.1, 1.08, 1.05] });
    const bz = -0.07,
      X = HW + (o.ext ?? 0.04);
    quad4(g, [-X, -0.02, bz], [-hw, -0.02, bz], [-hw, H + 0.02, bz], [-X, H + 0.02, bz]);
    quad4(g, [hw, -0.02, bz], [X, -0.02, bz], [X, H + 0.02, bz], [hw, H + 0.02, bz]);
    for (let i = 0; i < 10; i++) {
      const a = -hw + (w * i) / 10,
        b = a + w / 10;
      quad4(g, [a, topY(a), bz], [b, topY(b), bz], [b, H + 0.02, bz], [a, H + 0.02, bz]);
      if (sill > 0) quad4(g, [a, -0.02, bz], [b, -0.02, bz], [b, sill, bz], [a, sill, bz]);
    }
    if (sill > 0.05) {
      const sw = Math.min(HW - 0.01, hw + ring + 0.04),
        sh = Math.min(sill, o.sillOut ? sill : 0.26);
      g.set(mat, { seed: R(), wear: 0.6, tint: tone(R, 0.88) });
      const so = proud + (o.sillOut ?? 0.1);
      const sp = [
        [-depth - 0.1, sill - sh],
        [so - 0.08, sill - sh],
        [so, sill - sh * 0.7],
        [so, sill - 0.08],
        [so - 0.04, sill - 0.04],
        [-depth * 0.7, sill + 0.03],
        [-depth - 0.1, sill + 0.03],
      ];
      sideProfile(g, sp, -sw, sw, 0.02);
      if (HW - sw > 0.05) {
        run(-HW, -sw, sill - sh, sill);
        run(sw, HW, sill - sh, sill);
      }
      if (sill - sh > 0.05) run(-HW, HW, 0, sill - sh);
    } else {
      g.set(mat, { seed: R(), wear: 0.7, tint: tone(R, 0.85) });
      cbox(g, -hw - ring, -0.25, zb, hw + ring, 0, proud + 0.08, 0.025);
    }
    let jc = (o.courses || []).map(([a, b]) => [Math.max(a, sill), Math.min(b, ys)]).filter(([a, b]) => b - a > 0.05);
    if (!jc.length || jc.some(([a, b]) => b - a < 0.22)) {
      jc = [];
      let y = sill;
      for (const c of split(R, ys - sill, 0.6, 0.05)) {
        jc.push([y, y + c]);
        y += c;
      }
    }
    jc[0][0] = sill;
    jc.forEach(([a, b], i) => {
      const avail = HW - hw;
      let q = ring + (i % 2 ? 0.28 : 0);
      if (avail - q < 0.3) q = avail;
      for (const s of [-1, 1]) {
        stoneBox(g, R, s * hw, a + e, zb, s * (hw + q - e), b - e, proud + R() * 0.01);
        if (q < avail) run(s > 0 ? hw + q : -HW, s > 0 ? HW : -hw - q, a, b);
      }
    });
    if (arch) {
      const nv = (o.nv ?? Math.max(5, Math.round((2 * spread * rr) / 0.45))) | 1,
        A0 = Math.PI / 2 - spread,
        da = (2 * spread) / nv;
      const ro = rr + ring;
      const ext = (y) => {
        const d = y - cy;
        if (d >= ro) return 0;
        const x = Math.sqrt(ro * ro - d * d);
        return Math.max(0, x - 0.04);
      };
      let y = ys;
      const bands = split(R, H - ys, 0.55, 0.05);
      for (const bh of bands) {
        const a = y + e,
          b = y + bh - e;
        y += bh;
        if (ext(a) <= 0.02) {
          run(-HW, HW, a - e, b + e);
          continue;
        }
        for (const s of [-1, 1]) {
          let xo = ro * (spread < 1.5 ? Math.sin(spread) : 1) + 0.3;
          if (xo > HW - 0.3) xo = HW;
          const pts = [
            [Math.max(e, ext(a)), a],
            [xo - e, a],
            [xo - e, b],
          ];
          for (let k = 0; k < 8; k++) {
            const yy = mix(b, a, k / 8);
            pts.push([Math.max(e, ext(yy)), yy]);
          }
          g.set(fillMat, { seed: R(), tint: tone(R) });
          extrude(
            g,
            pts.map(([px, py]) => [px * s, py]),
            -back,
            zf0,
            { noBack: true },
          );
          if (xo < HW) run(s > 0 ? xo : -HW, s > 0 ? HW : -xo, a - e, b + e);
        }
      }
      for (let i = 0; i < nv; i++) {
        const key = i === nv >> 1;
        vouss(
          g,
          R,
          0,
          cy,
          rr,
          Math.min(ro + (key ? 0.12 : 0), key ? H - cy + 0.05 : 99),
          A0 + i * da,
          A0 + (i + 1) * da,
          zb,
          proud + (key ? 0.06 : R() * 0.01),
          mat,
        );
      }
      if (o.hood) {
        g.set(mat, { wear: 0.7, seed: 0.6, tint: tone(R, 0.9) });
        const pts = [],
          hr = ro + 0.1;
        for (let i = 0; i <= 24; i++) {
          const a = A0 + (2 * spread * i) / 24;
          pts.push([Math.cos(a) * hr, cy + Math.sin(a) * hr, proud + 0.06]);
        }
        if (spread > 1.5) {
          pts.unshift([hr + 0.3, cy - 0.05, proud + 0.06]);
          pts.push([-hr - 0.3, cy - 0.05, proud + 0.06]);
        }
        sweep(g, pts, rectSec(0.16, 0.2, 0.05), { up: [0, 0, 1], caps: true });
        for (const s of [-1, 1])
          stoneBox(g, R, s * (hw - 0.06), ys - 0.2, -depth, s * (hw + ring + 0.25), ys, proud + 0.1, 0.03);
      }
    } else {
      const lh = Math.min(H - ys, clamp(w * 0.36, 0.36, 0.6)),
        lw = Math.min(HW, hw + ring + 0.08);
      if (w > 1.3 && !o.mono) {
        const n = 5,
          b0 = hw + ring * 0.6;
        for (let i = 0; i < n; i++) {
          const u0 = -1 + (2 * i) / n,
            u1 = u0 + 2 / n;
          g.set(mat, { seed: R(), wear: 0.4, tint: tone(R, 0.86) });
          extrude(
            g,
            [
              [u0 * b0 + e, ys + e],
              [u1 * b0 - e, ys + e],
              [u1 * lw - e, ys + lh - e],
              [u0 * lw + e, ys + lh - e],
            ],
            zb,
            proud + (i === 2 ? 0.05 : 0.01),
            { ch: 0.02, noBack: true },
          );
        }
        for (const s of [-1, 1]) {
          g.set(fillMat, { seed: R(), tint: tone(R) });
          extrude(
            g,
            [
              [s * (b0 + e), ys + e],
              [s * (HW + 0.002), ys + e],
              [s * (HW + 0.002), ys + lh - e],
              [s * Math.min(HW - 0.001, lw + e), ys + lh - e],
            ],
            -back,
            zf0 - (HW - lw < 0.02 ? 0.02 : 0),
            { noBack: true },
          );
        }
      } else {
        stoneBox(g, R, -lw + e, ys + e, zb, lw - e, ys + lh - e, proud + 0.02, 0.03);
        if (HW - lw > 0.05) {
          run(-HW, -lw, ys, ys + lh);
          run(lw, HW, ys, ys + lh);
        }
      }
      if (H - ys - lh > 0.05) {
        let y = ys + lh;
        for (const c of split(R, H - y, 0.55, 0)) {
          run(-HW, HW, y, y + c);
          y += c;
        }
      }
    }
  }
  const zf = -depth;
  if (o.hollow) {
    sink(g, 0, depth, 0.45);
    append(gOut, g);
    return {};
  }
  const arc = (ins, n = 16) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const a = Math.PI / 2 - spread + (2 * spread * i) / n;
      return [Math.cos(a) * (rr - ins), cy + Math.sin(a) * (rr - ins)];
    });
  if (isDoor) {
    if (arch) {
      g.set(lit ? MAT.WINDOW : MAT.GLASS, { seed: R(), ao: lit ? 1 : 0.5 });
      poly(
        g,
        arc(0.0).map(([x, y]) => [x, Math.max(ys - 0.02, y), zf - 0.08]),
        [0, 0, 1],
      );
      g.set(kind === 'irondoor' ? MAT.BRONZE : MAT.IRON, { wear: 0.5, tint: [1.3, 1.0, 0.8] });
      cbox(g, -hw - 0.05, ys - 0.1, zf - 0.1, hw + 0.05, ys + 0.05, zf + 0.08, 0.015);
      for (const [x, y] of arc(0, 6).slice(1, 6)) beam(g, [0, ys, zf - 0.02], [x, y, zf - 0.02], 0.045, 0.05);
      sweep(
        g,
        arc(rr * 0.62, 14).map(([x, y]) => [x, Math.max(ys, y), zf - 0.01]),
        0.03,
        { up: [0, 0, 1], seg: 6 },
      );
      sweep(
        g,
        arc(0.04, 16).map(([x, y]) => [x, Math.max(ys, y), zf - 0.01]),
        rectSec(0.08, 0.1),
        { up: [0, 0, 1] },
      );
    }
    door(g, R, w, ys - sill, sill, zf, kind === 'irondoor');
  } else {
    const glow = kind === 'lit' || (kind === 'ajar' && lit);
    const gt = o.glowTint ?? [1, 1, 1];
    g.set(glow ? MAT.WINDOW : MAT.GLASS, {
      seed: o.glowSeed ?? R(),
      cavity: glow ? (o.glowCav ?? 0) : 0.6,
      ao: glow ? 1 : 0.5,
      tint: gt,
    });
    const gz = zf - 0.06;
    if (glow) {
      const nz = 6,
        ph = R() * 6;
      grid(g, 6, nz, (i, j) => {
        const x = -hw - 0.02 + ((w + 0.04) * i) / 6,
          yy = mix(sill - 0.02, topY(clamp(x, -hw, hw)) + 0.02, j / nz);
        const k = 0.7 + 0.3 * Math.sin(clamp(j / nz) * 2.6 + 0.2) * (0.8 + 0.2 * Math.sin(i + ph));
        return [x, yy, gz, x, yy, 0, 0, 1, gt[0] * k, gt[1] * k, gt[2] * k];
      });
    } else
      grid(g, 8, 1, (i, j) => {
        const x = -hw - 0.02 + ((w + 0.04) * i) / 8,
          yy = j ? topY(clamp(x, -hw, hw)) + 0.02 : sill - 0.02;
        return [x, yy, gz, x, yy];
      });
    g.set(o.bars === 'wood' ? MAT.WOOD : MAT.PAINTED, { seed: R(), tint: o.barTint ?? [1.5, 1.4, 1.3], ao: 0.9 });
    const nx = Math.max(2, Math.round(w / 0.42)),
      ny = Math.max(2, Math.round((ys - sill) / 0.48));
    for (let i = 1; i < nx; i++) {
      const x = -hw + (w * i) / nx,
        k = i * 2 === nx ? 0.04 : 0.022;
      cbox(g, x - k, sill, gz - 0.01, x + k, topY(x) + 0.02, zf + 0.02, 0, 16);
    }
    for (let j = 1; j <= ny; j++) {
      if (j === ny && !arch) continue;
      const y = sill + ((ys - sill) * j) / ny,
        k = j === ny || j * 2 === ny ? 0.04 : 0.022;
      cbox(g, -hw, y - k, gz - 0.005, hw, y + k, zf + 0.015, 0, 16);
    }
    for (const s of [-1, 1]) cbox(g, s * hw, sill, gz - 0.01, s * (hw - 0.07), ys, zf + 0.03, 0, 16);
    if (arch)
      sweep(
        g,
        arc(0.035).map(([x, y]) => [x, y, zf - 0.01]),
        rectSec(0.07, 0.08),
        { up: [0, 0, 1] },
      );
    else cbox(g, -hw, ys - 0.07, gz - 0.01, hw, ys, zf + 0.028, 0, 16);
    if (kind === 'shutter' || kind === 'ajar')
      shutter(g, R, hw, sill, h, kind === 'ajar' ? -0.35 : zf + Math.min(0.45, depth * 0.5), topY, kind === 'ajar');
    else if (o.grille) {
      g.set(MAT.IRON, { wear: 0.5 });
      for (let i = 1; i < 5; i++) {
        const x = -hw + (w * i) / 5;
        rod(g, [x, sill - 0.05, zf + 0.3], [x, topY(x) + 0.05, zf + 0.3], 0.024, 0.024, 6);
      }
      cbox(g, -hw - 0.05, sill + h * 0.48, zf + 0.28, hw + 0.05, sill + h * 0.48 + 0.06, zf + 0.32, 0);
    }
  }
  g.set(MAT.MORTAR, { cavity: 1, ao: 0.2 });
  cbox(g, -hw - 0.3, sill - 0.2, zf - 0.5, hw + 0.3, sill + h + 0.3, zf - 0.2, 0);
  sink(g, 0, depth, o.shade ?? 0.45);
  append(gOut, g);
  return { light: [0, sill + h * 0.5, -0.3], out: [0, sill + h * 0.5, 0.8] };
}
export function append(dst, src) {
  const base = dst.nv;
  for (let i = 0; i < src.nv; i++) {
    const o = i * 8,
      q = i * 32 + 12;
    dst.p0 = src.u[o + 6];
    dst.p1 = src.u[o + 7];
    dst.v(
      src.f[o],
      src.f[o + 1],
      src.f[o + 2],
      src.s[q] / 127,
      src.s[q + 1] / 127,
      src.s[q + 2] / 127,
      src.f[o + 4],
      src.f[o + 5],
    );
  }
  for (let i = 0; i < src.ni; i += 3) dst.tri(base + src.idx[i], base + src.idx[i + 1], base + src.idx[i + 2]);
}

function shutter(g, R, hw, sill, h, z, topY, ajar) {
  const tint = ajar ? [1.5, 0.8, 0.65] : R() < 0.5 ? [1.1, 1.3, 1.2] : [1.45, 0.85, 0.7];
  for (const s of [-1, 1]) {
    g.push(cat(T(s * (hw - 0.02), sill + 0.03, z), rotY(ajar ? s * (1.2 + R() * 0.25) : 0)));
    const lw = hw - 0.03,
      outline = [
        [0, 0],
        [-s * lw, 0],
      ],
      yAt = (u) => topY(s * (hw - 0.02 - u)) - sill - 0.06;
    for (let i = 0; i <= 6; i++) {
      const u = lw * (1 - i / 6);
      outline.push([-s * u, yAt(u)]);
    }
    g.set(MAT.PAINTED, { seed: R(), wear: 0.6, tint });
    extrude(g, outline, -0.03, 0.03, { ch: 0.01 });
    const hh = yAt(0.02);
    for (let yy = 0.2; yy < yAt(lw * 0.8) - 0.15; yy += 0.22)
      cbox(g, -s * 0.08, yy, 0.03, -s * (lw - 0.1), yy + 0.1, 0.045, 0.015, 16);
    g.set(MAT.IRON, { seed: R(), wear: 0.6 });
    for (const f of [0.14, 0.55, 0.92]) {
      cbox(g, 0, hh * f - 0.04, 0.03, -s * lw * 0.92, hh * f + 0.04, 0.065, 0.008);
      for (let k = 1; k < 5; k++) rivetAt(g, -s * lw * k * 0.2, hh * f, 0.065);
      rod(g, [0, hh * f - 0.09, 0.05], [0, hh * f + 0.09, 0.05], 0.04, 0.04, 8, true);
    }
    cbox(g, -s * (lw - 0.07), 0.05, 0.03, -s * (lw - 0.01), yAt(lw - 0.04) - 0.04, 0.06, 0);
    g.pop();
  }
  if (!ajar) {
    g.set(MAT.IRON, { wear: 0.7 });
    cbox(g, -hw - 0.05, sill + h * 0.38, z + 0.07, hw + 0.05, sill + h * 0.38 + 0.12, z + 0.12, 0.012);
    for (const s of [-0.6, 0.6])
      cbox(g, s * hw - 0.04, sill + h * 0.38 - 0.06, z + 0.03, s * hw + 0.04, sill + h * 0.38 + 0.18, z + 0.14, 0.01);
  }
}

function door(g, R, w, H, sill, z, iron) {
  const hw = w / 2,
    leaves = w > 1.5 ? 2 : 1,
    lw = w / leaves,
    top = sill + H;
  for (let l = 0; l < leaves; l++) {
    const x0 = -hw + l * lw,
      s = l ? -1 : 1,
      hinge = l ? x0 + lw : x0,
      off = iron ? 0.03 : 0;
    const brass = () => g.set(MAT.BRONZE, { seed: 0.4 + l * 0.3, wear: 0.5, tint: [1.35, 1.0, 0.75] });
    if (iron) {
      brass();
      cbox(g, x0 + 0.006, sill, z - 0.12, x0 + lw - 0.006, top, z, 0.01, 16);
      const pc = 2,
        pr = Math.round(H / 0.65),
        pw = (lw - 0.16) / pc,
        ph = (H - 0.16) / pr;
      for (let i = 0; i < pc; i++)
        for (let j = 0; j < pr; j++) {
          const px = x0 + 0.08 + i * pw,
            py = sill + 0.08 + j * ph;
          brass();
          cbox(g, px + 0.06, py + 0.06, z, px + pw - 0.06, py + ph - 0.06, z + 0.03, 0.03, 16);
          g.set(MAT.BRONZE, { wear: 0.9, tint: [1.8, 1.2, 0.7] });
          for (const [a, b] of [
            [0, 0],
            [1, 0],
            [0, 1],
            [1, 1],
          ])
            rivetAt(g, px + a * pw, py + b * ph, z, 0.028);
        }
    } else {
      const np = Math.max(4, Math.round(lw / 0.18));
      for (let i = 0; i < np; i++) {
        const pw = lw / np,
          t = 0.8 + R() * 0.35;
        g.set(MAT.WOOD, { seed: R(), wear: 0.4, tint: [t, t * 0.95, t * 0.9] });
        cbox(g, x0 + i * pw + 0.004, sill, z - 0.08, x0 + (i + 1) * pw - 0.004, top, z + R() * 0.01, 0.012, 16);
      }
    }
    g.set(MAT.IRON, { wear: 0.6 });
    for (const f of [0.12, 0.5, 0.88]) {
      const y = sill + H * f;
      extrude(
        g,
        [
          [hinge, y - 0.07],
          [hinge + s * lw * 0.7, y - 0.035],
          [hinge + s * lw * 0.78, y - 0.08],
          [hinge + s * lw * 0.88, y],
          [hinge + s * lw * 0.78, y + 0.08],
          [hinge + s * lw * 0.7, y + 0.035],
          [hinge, y + 0.07],
        ],
        z + off,
        z + off + 0.03,
        { ch: 0.008 },
      );
      for (let k = 0; k < 5; k++) rivetAt(g, hinge + s * lw * (0.08 + k * 0.15), y, z + off + 0.03, 0.025);
    }
    const hx = hinge + s * (lw - 0.14),
      hy = sill + Math.min(1.25, H * 0.45);
    cbox(g, hx - 0.06, hy - 0.05, z, hx + 0.06, hy + 0.12, z + 0.08, 0.01);
    g.set(MAT.BRONZE, { wear: 0.9, tint: [1.8, 1.2, 0.7] });
    sweep(
      g,
      Array.from({ length: 13 }, (_, i) => [
        hx + Math.sin((i / 12) * TAU) * 0.1,
        hy - 0.1 + Math.cos((i / 12) * TAU) * 0.1,
        z + 0.1,
      ]),
      0.02,
      { up: [0, 0, 1], seg: 6 },
    );
  }
}
