import { Rng, hash, noise, clamp, sat, mix, sstep, frameOf, TAU } from '../corals/util.js';
import { SPECIES, SP } from '../corals/species.js';
import { K, G, H, O_R, O_C, O_G, O_L, O_O, OCC, TABLE, STRIDE, COS, SIN } from '../corals/site.js';
import { outlineGuard } from '../lib/habitat.js';
import { isThicket } from '../lib/habitat-stands.js';
import { SOFT } from './softseats.js';

export const INFILL = {
  on: true,
  max: 450,
  far: 16,
  near: 2.5,
  r: 0.32,
  sigma: 0.4,
  kin: 0.6,
  gap: 0.12,
  lod: 1.25,
  lodMin: 6.0,
  hmax: 0.34,
  budget: 1.4e6,
  off: 0.15,
  minY: -0.6,
  foot: 0.72,
  per: 2,
};

const DENS = {
  massive: 1,
  crust: 0,
  branch: 0.6,
  hispid: 0.8,
  bush: 0.8,
  column: 0.85,
  corymb: 0.85,
  table: TABLE,
  whorl: 0.8,
  shelf: 0.8,
};
const OK = new Set(['corymb', 'bush', 'hispid', 'branch', 'massive', 'crust']);

const cost = (d, r, f) =>
  (f === 'massive' || f === 'crust' ? 0.25 : 1) *
  Math.PI *
  r *
  r *
  clamp(60000 / Math.max(1, d - 1.5) ** 1.5, 500, 30000);

class Grid {
  constructor(s) {
    this.s = s;
    this.m = new Map();
  }
  key(i, j, k) {
    return ((i + 512) * 1024 + (j + 512)) * 1024 + (k + 512);
  }
  add(c) {
    const s = this.s,
      k = this.key(Math.floor(c.x / s), Math.floor(c.y / s), Math.floor(c.z / s));
    let a = this.m.get(k);
    if (!a) this.m.set(k, (a = []));
    a.push(c);
  }
  near(x, y, z, r, out) {
    out.length = 0;
    const s = this.s;
    const i0 = Math.floor((x - r) / s),
      i1 = Math.floor((x + r) / s),
      j0 = Math.floor((y - r) / s),
      j1 = Math.floor((y + r) / s),
      k0 = Math.floor((z - r) / s),
      k1 = Math.floor((z + r) / s);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++)
        for (let k = k0; k <= k1; k++) {
          const a = this.m.get(this.key(i, j, k));
          if (a) for (let q = 0; q < a.length; q++) out.push(a[q]);
        }
    return out;
  }
}

function gapTo(c, x, y, z) {
  const dx = x - c.x,
    dy = y - c.y,
    dz = z - c.z;
  const h = dx * c.ax + dy * c.ay + dz * c.az;
  if (h > c.hh + 0.1 || h < -0.2 - c.lift) return 9;
  const u = dx * c.ux + dy * c.uy + dz * c.uz,
    v = dx * c.vx + dy * c.vy + dz * c.vz,
    d = Math.sqrt(u * u + v * v);
  if (d > c.ext + 1.5) return 9;
  let f = (Math.atan2(v, u) / TAU) * K;
  if (f < 0) f += K;
  const i = Math.min(K - 1, f | 0),
    t = f - i;
  return d - (c.r[i] + (c.r[(i + 1) % K] - c.r[i]) * t) * c.k;
}

function within(c, x, y, z, lim) {
  const dx = x - c.x,
    dy = y - c.y,
    dz = z - c.z;
  const h = dx * c.ax + dy * c.ay + dz * c.az;
  if (h > c.hh + 0.1 || h < -0.2 - c.lift) return false;
  const u = dx * c.ux + dy * c.uy + dz * c.uz,
    v = dx * c.vx + dy * c.vy + dz * c.vz,
    d = Math.sqrt(u * u + v * v);
  if (d > c.ext + 1.5 || d - c.reach >= lim) return false;
  let f = (Math.atan2(v, u) / TAU) * K;
  if (f < 0) f += K;
  const i = Math.min(K - 1, f | 0),
    t = f - i;
  return d - (c.r[i] + (c.r[(i + 1) % K] - c.r[i]) * t) * c.k < lim;
}
function hitBy(near, x, y, z, clone) {
  for (let m = 0; m < near.length; m++) {
    const q = near[m];
    if (within(q, x, y, z, q.clone && q.clone === clone ? -0.08 : -0.03)) return true;
  }
  return false;
}

export function infill(ctx, T, D, n, X, XW, attach, blocked, o = INFILL) {
  const t0 = performance.now();
  const { layout, clearance: CL } = ctx,
    rock = T.rockSdf || T.sdf,
    S = T.samples,
    ns = T.sampleCount;
  const seed = hash((ctx.engine?.seed ?? 1) >>> 0, 4243);
  const other = (ctx.shared?.grownBodies || ctx.shared?.physicsBodies)?.[0],
    guard = outlineGuard(layout, other ? (t) => other(t)?.pos : null);
  const cams = [];
  const VL = o.film || layout;
  for (let i = 0; i < 36; i++) {
    const c = VL.cameraAt(((i + 0.25) / 36) * VL.DURATION),
      p = c.position,
      t = c.target;
    let fx = t[0] - p[0],
      fy = t[1] - p[1],
      fz = t[2] - p[2];
    const l = Math.hypot(fx, fy, fz);
    fx /= l;
    fy /= l;
    fz /= l;
    let rx = -fz,
      rz = fx;
    const rl = Math.hypot(rx, rz);
    rx /= rl;
    rz /= rl;
    const ty = Math.tan((c.fovY * Math.PI) / 360);
    cams.push({
      x: p[0],
      y: p[1],
      z: p[2],
      fx,
      fy,
      fz,
      rx,
      rz,
      ux: -rz * fy,
      uy: rz * fx - rx * fz,
      uz: rx * fy,
      ty,
      tx: (ty * 16) / 9,
    });
  }
  const view = (x, y, z) => {
    let best = 1e9,
      any = 1e9;
    for (const c of cams) {
      const dx = x - c.x,
        dy = y - c.y,
        dz = z - c.z,
        d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < any) any = d;
      if (d >= best) continue;
      const f = dx * c.fx + dy * c.fy + dz * c.fz;
      if (
        f > 0 &&
        Math.abs(dx * c.rx + dz * c.rz) < f * c.tx + 0.6 &&
        Math.abs(dx * c.ux + dy * c.uy + dz * c.uz) < f * c.ty + 0.6
      )
        best = d;
    }
    return [best, any];
  };
  const keepOut = (layout.ANEMONE_ANCHORS || []).map((a) => [a.x, T.surfaceAt(a.x, a.z).y, a.z, a.size * 0.5 + 0.15]);
  for (const a of attach || []) keepOut.push([a.pos[0], a.pos[1], a.pos[2], (a.size || 0.4) * 0.5 + 0.1]);
  for (const e of layout.STAGING?.events || [])
    if (e.position && (e.kind === 'cover' || e.kind === 'sand')) keepOut.push([...e.position, (e.radius || 1) * 0.8]);
  for (const c of layout.CAVES || []) keepOut.push([c.x, c.y, c.z, c.r * 0.8]);
  for (const q of SOFT) keepOut.push([q[0], q[1], q[2], q[3] + 0.15]);
  const clearOf = (x, y, z) => {
    let b = 9;
    for (const k of keepOut) {
      const dx = x - k[0],
        dz = z - k[2];
      if (Math.abs(dx) > 4 || Math.abs(dz) > 4) continue;
      b = Math.min(b, Math.hypot(dx, (y - k[1]) * 0.7, dz) - k[3]);
    }
    return b;
  };
  const grid = new Grid(1.5),
    nb = [];
  const body = (c) => {
    let e = 0;
    for (let k = 0; k < K; k++) e = Math.max(e, c.r[k]);
    c.ext = e;
    c.den = DENS[c.F.form];
    c.orad = Math.max(c.R * 0.85, c.hh * 0.55);
    c.ox = c.x + c.ax * c.hh * 0.45;
    c.oy = c.y + c.ay * c.hh * 0.45;
    c.oz = c.z + c.az * c.hh * 0.45;
    c.k = c.own
      ? 0.8
      : c.F.form === 'crust'
        ? 0.3
        : c.F.form === 'table'
          ? 0.3
          : c.F.form === 'massive'
            ? 0.85
            : c.F.form === 'shelf'
              ? 0.5
              : o.foot * (c.F.form === 'bush' || c.F.form === 'whorl' ? 0.85 : 1);
    c.reach = c.ext * Math.max(0, c.k) + 1e-6;
    grid.add(c);
    return c;
  };
  for (let i = 0; i < n; i++) {
    const b = i * STRIDE,
      g = (k) => D[b + H[k]];
    if (g('dist') > o.far + 8 || (o.skip && o.skip(i))) continue;
    const c = { i, r: D.subarray(b + O_R, b + O_R + K), F: SPECIES[g('sp')] };
    for (const k of [
      'x',
      'y',
      'z',
      'ax',
      'ay',
      'az',
      'ux',
      'uy',
      'uz',
      'vx',
      'vy',
      'vz',
      'sp',
      'R',
      'lift',
      'clone',
      'seed',
    ])
      c[k] = g(k);
    c.hh = c.F.layer ? 0.15 : clamp(X && X[i * XW] > 0 ? X[i * XW] : c.R * 0.5, 0.05, 1.2);
    body(c);
  }
  const cand = [];
  for (let i = 0; i < ns; i++) {
    const b = i * 12,
      x = S[b],
      y = S[b + 1],
      z = S[b + 2];
    if (S[b + 4] < o.minY || S[b + 9] > 0.6) continue;
    const [d, any] = view(x, y, z);
    if (any < o.near) continue;
    const r = (hash(i, 77, seed) & 0xffff) / 65536;
    let w;
    if (d < o.far) w = 1 / (1 + d * (o.wide || 0.12));
    else if (any < (o.offFar || 14) && r < o.off) w = 0.3;
    else continue;
    for (let m = 0; m < (d < 12 ? o.per : 1); m++)
      cand.push([w * (0.5 + r) * (m ? 0.8 : 1), i, Math.min(d, any * 1.3 + 4), m]);
  }
  cand.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  const grad = (x, y, z, e) => {
    const gx = rock(x + e, y, z) - rock(x - e, y, z),
      gy = rock(x, y + e, z) - rock(x, y - e, z),
      gz = rock(x, y, z + e) - rock(x, y, z - e),
      l = Math.hypot(gx, gy, gz) || 1;
    return [gx / l, gy / l, gz / l];
  };
  const out = [],
    fr = new Float64Array(6);
  let spent = 0;
  const STRAY_UP = [
    'corymbose',
    'corymbose',
    'pocillopora',
    'porites',
    'hispid',
    'corymbose',
    'pocillopora',
    'corymbose',
  ];
  const STRAY_WALL = [
    'corymbose',
    'porites',
    'corymbose',
    'corymbose',
    'pocillopora',
    'lobophyllia',
    'porites',
    'corymbose',
  ];
  for (const [, i, d, sub] of cand) {
    if (out.length >= o.max || spent > o.budget) break;
    const b = i * 12;
    let x = S[b],
      y = S[b + 1],
      z = S[b + 2],
      nx = S[b + 3],
      ny = S[b + 4],
      nz = S[b + 5];
    const rng = new Rng(hash(i, 911 + sub, seed));
    if (sub) {
      let jx = rng.sym(0.3),
        jy = rng.sym(0.3),
        jz = rng.sym(0.3);
      const q = jx * nx + jy * ny + jz * nz;
      x += jx - nx * q;
      y += jy - ny * q;
      z += jz - nz * q;
    }
    let free = 9,
      kin = null,
      kd = 9;
    grid.near(x, y, z, 1.8, nb);
    for (const q of nb) {
      const gp = gapTo(q, x, y, z);
      if (gp < free) free = gp;
      if (gp < kd && OK.has(q.F.form) && q.F.form !== 'crust') {
        kd = gp;
        kin = q;
      }
    }
    if (free < o.gap) continue;
    const rise = y - T.sandHeight(x, z);
    if (rise < 0.25) continue;
    const room = clearOf(x, y, z);
    if (room < 0.12) continue;
    if (blocked && blocked(x, y, z, 0.2, 0.25)) continue;
    const wide = grad(x, y, z, 0.35);
    if (nx * wide[0] + ny * wide[1] + nz * wide[2] > 0.2) {
      nx = mix(nx, wide[0], 0.6);
      ny = mix(ny, wide[1], 0.6);
      nz = mix(nz, wide[2], 0.6);
      const l = Math.hypot(nx, ny, nz);
      nx /= l;
      ny /= l;
      nz /= l;
    }
    for (let it = 0; it < 3; it++) {
      const dd = clamp(rock(x, y, z), -0.2, 0.2);
      x -= nx * dd;
      y -= ny * dd;
      z -= nz * dd;
    }
    if (rock(x + nx * 0.4, y + ny * 0.4, z + nz * 0.4) < 0.15) continue;
    let hmax = o.hmax * mix(0.8, 1.3, sstep(4, 14, d));
    if (CL.growthClearance(x + nx * 0.2, y + ny * 0.2, z + nz * 0.2, 0.25, 0.4) < 0) {
      if (CL.growthClearance(x, y, z, 0.1, 0.15) < 0) continue;
      hmax = 0.16;
    }
    const gr = guard(x, y, z, 0.3);
    if (gr < hmax) hmax = Math.max(0.14, gr);
    if (rise < 1) hmax = Math.min(hmax, 0.15 + 0.2 * rise);
    if (o.room) {
      const fr0 = o.room(x, y, z, 0.25);
      if (fr0 < 0.12) continue;
      hmax = Math.min(hmax, fr0);
    }
    let sp,
      clone = 0,
      from = -1;
    const steep = ny < 0.45;
    if (
      kin &&
      kd < 1.2 &&
      rng.chance(kin.F.form === 'massive' ? 0.15 : o.kin) &&
      !(steep && (kin.F.form === 'branch' || kin.F.form === 'hispid'))
    ) {
      sp = kin.sp;
      clone = kin.clone;
      from = kin.from ?? kin.i;
    } else {
      const cell = hash(Math.floor(x / 1.6), Math.floor(y / 1.6), Math.floor(z / 1.6) + seed);
      const L = steep ? STRAY_WALL : STRAY_UP;
      sp = SP[L[(rng.chance(0.7) ? cell : (rng.next() * 1e6) | 0) % L.length]];
      clone = 200000 + (cell % 50000);
    }
    if (sp === SP.staghorn) sp = d < 8 ? SP.corymbose : SP.hispid;
    if (sp === SP.hispid && d < 6) sp = SP.corymbose;
    if (hmax < 0.18 && sp === SP.hispid) sp = SP.corymbose;
    if (sp !== (kin && kin.sp)) from = -1;
    const F = SPECIES[sp];
    const tilt = Math.min(1, Math.max(F.tilt, 0.6) + 0.3 * (1 - sstep(0.1, 0.8, ny)));
    let ax = nx * tilt,
      ay = ny * tilt + (1 - tilt),
      az = nz * tilt;
    {
      const l = Math.hypot(ax, ay, az);
      ax /= l;
      ay /= l;
      az /= l;
    }
    frameOf(ax, ay, az, fr);
    const c = {
      x,
      y,
      z,
      ax,
      ay,
      az,
      ux: fr[0],
      uy: fr[1],
      uz: fr[2],
      vx: fr[3],
      vy: fr[4],
      vz: fr[5],
      nx,
      ny,
      nz,
      sp,
      F,
      r: new Float32Array(K),
      con: new Float32Array(K),
      lift: 0,
      clone,
      from,
      seed: hash(i, 31 + sub, seed) & 0xffffff,
      own: true,
      d,
      hmax,
      ao: S[b + 6],
      expo: S[b + 7],
      sky: S[b + 10],
      gnd: new Float32Array(K * G),
      lit: new Float32Array(K),
    };
    const far1 = o.wide ? sstep(14, 28, d) : 0;
    const want =
      clamp(
        o.r * mix(0.9, 1.3, sstep(4, 16, d)) * (1 + 0.3 * far1) * Math.exp(rng.gauss() * o.sigma),
        0.15,
        0.5 + 0.2 * far1,
      ) * (F.form === 'massive' ? 0.85 : 1);
    const ph = rng.range(0, 50);
    let lx = 0,
      ly = 1,
      lz = 0;
    const near = nb.slice();
    for (let k = 0; k < K; k++) {
      const dx = c.ux * COS[k] + c.vx * SIN[k],
        dy = c.uy * COS[k] + c.vy * SIN[k],
        dz = c.uz * COS[k] + c.vz * SIN[k];
      const lim = Math.min(room + 0.1, want * (1 + 0.3 * noise(COS[k] * 1.3 + ph, SIN[k] * 1.3, ph * 0.7)));
      let s = 0.06,
        gh = 0;
      for (; s < lim; s += 0.07) {
        const px = x + dx * s + ax * gh,
          py = y + dy * s + ay * gh,
          pz = z + dz * s + az * gh;
        if (hitBy(near, px, py, pz, clone)) {
          c.con[k] = 0.01;
          break;
        }
        const dd = rock(px, py, pz);
        if (Math.abs(dd) > 0.2) break;
        gh -= dd;
        if (py - T.sandHeight(px, pz) < 0.08) break;
      }
      c.r[k] = Math.max(0.06, Math.min(s, lim));
      const open = sat(
        0.5 + rock(x + dx * 0.5 + ax * 0.25, y + dy * 0.5 + ay * 0.25 + 0.2, z + dz * 0.5 + az * 0.25) * 1.6,
      );
      lx += dx * open * 0.25;
      lz += dz * open * 0.25;
      ly += dy * open * 0.25;
    }
    {
      const R0 = c.r.slice();
      for (let k = 0; k < K; k++) c.r[k] = 0.5 * R0[k] + 0.25 * (R0[(k + 1) % K] + R0[(k + K - 1) % K]);
    }
    let a2 = 0;
    for (let k = 0; k < K; k++) a2 += c.r[k] * c.r[k];
    c.R = Math.sqrt(a2 / K);
    if (c.R < 0.12) continue;
    {
      const ll = Math.hypot(lx, ly, lz);
      lx /= ll;
      ly /= ll;
      lz /= ll;
    }
    c.lx = lx * c.ux + ly * c.uy + lz * c.uz;
    c.ly = lx * ax + ly * ay + lz * az;
    c.lz = lx * c.vx + ly * c.vy + lz * c.vz;
    c.hh = Math.min(hmax, F.form === 'corymb' ? 0.1 + 0.23 * Math.max(0, c.R - 0.15) : c.R * F.h * 0.85);
    for (let k = 0; k < K; k++) {
      const dx = c.ux * COS[k] + c.vx * SIN[k],
        dy = c.uy * COS[k] + c.vy * SIN[k],
        dz = c.uz * COS[k] + c.vz * SIN[k];
      const rr = c.r[k] + 0.15,
        px0 = x + dx * rr + ax * 0.2,
        py0 = y + dy * rr + ay * 0.2,
        pz0 = z + dz * rr + az * 0.2;
      c.lit[k] = sat(
        0.5 * sat(rock(px0, py0, pz0) / 0.25) +
          0.5 * sat(rock(px0 + ax * 0.2, py0 + ay * 0.2 + 0.2, pz0 + az * 0.2) / 0.45),
      );
      let gh = 0;
      for (let j = 1; j < G; j++) {
        const s = (c.r[k] * j) / (G - 1),
          px = x + dx * s,
          py = y + dy * s,
          pz = z + dz * s,
          prev = gh;
        for (let it = 0; it < 2; it++) {
          const dd = clamp(rock(px + ax * gh, py + ay * gh, pz + az * gh), -0.25, 0.25);
          gh -= dd;
          if (Math.abs(dd) < 0.01) break;
        }
        const st = (c.r[k] / (G - 1)) * 0.9 + 0.01;
        gh = clamp(gh, prev - st, prev + st);
        c.gnd[k * G + j] = gh;
      }
    }
    c.dist = Math.max(o.lodMin, d * o.lod);
    spent += cost(c.dist, c.R, F.form);
    out.push(body(c));
  }
  const E = new Float32Array(out.length * STRIDE);
  out.forEach((c, m) => {
    const b = m * STRIDE,
      put = (k, v) => (E[b + H[k]] = v);
    for (const k of [
      'x',
      'y',
      'z',
      'ax',
      'ay',
      'az',
      'ux',
      'uy',
      'uz',
      'vx',
      'vy',
      'vz',
      'nx',
      'ny',
      'nz',
      'sp',
      'seed',
      'dist',
      'lx',
      'ly',
      'lz',
      'expo',
      'ao',
      'hmax',
      'clone',
      'R',
    ])
      put(k, c[k]);
    put('vigor', 1);
    put('age', 20);
    put('light', c.sky);
    put('life', clamp(c.R / c.F.rmax, 0.3, 0.9));
    E.set(c.r, b + O_R);
    E.set(c.con, b + O_C);
    E.set(c.gnd, b + O_G);
    E.set(c.lit, b + O_L);
    const list = [];
    for (const q of grid.near(c.x, c.y, c.z, c.R + 1.5, nb)) {
      if (q === c || !q.den) continue;
      const d = Math.max(q.orad * 0.5, Math.hypot(q.ox - c.ox, q.oy - c.oy, q.oz - c.oz) - c.R * 0.6);
      if (d > q.orad * 3.5) continue;
      list.push([(q.orad / d) ** 2 * Math.min(1, q.den), q]);
    }
    list.sort((p, q) => q[0] - p[0] || p[1].seed - q[1].seed);
    for (let k = 0; k < Math.min(OCC, list.length); k++) {
      const q = list[k][1];
      E.set(
        [q.ox, q.oy, q.oz, q.orad, c.clone && q.clone === c.clone && isThicket(c.F.form) ? q.den * 0.75 : q.den],
        b + O_O + k * 5,
      );
    }
  });
  return {
    E,
    n: out.length,
    list: out,
    ms: Math.round(performance.now() - t0),
    cand: cand.length,
    spent: Math.round(spent),
  };
}
