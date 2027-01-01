import { Rng, hash, noise, clamp, sat, mix, sstep, frameOf, TAU } from '../corals/util.js';
import { SPECIES, SP } from '../corals/species.js';
import { K, G, H, O_R, O_C, O_G, O_L, O_O, OCC, TABLE, STRIDE, COS, SIN } from '../corals/site.js';
import { XW } from '../grown/plan.js';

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
const fr = new Float64Array(6);

let NB = new Float64Array(7 * 256),
  RAY = new Int32Array(256);
const R0 = new Float32Array(K);
const PACKED = [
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
  'lift',
  'vigor',
];
const PACKI = PACKED.map((k) => H[k]);
const EPS = 1e-9,
  OW = new Float64Array(OCC),
  OQ = new Array(OCC).fill(null);

class Cell {
  constructor(i, j, k) {
    this.a = [];
    this.n = 0;
    this.f = new Float64Array(4 * 8);
    this.i = i;
    this.j = j;
    this.k = k;
    this.far = -Infinity;
  }
  push(c) {
    this.a.push(c);
    if (c.layer || (!c.custom && c.F.layer === 1)) return;
    if (this.n * 4 === this.f.length) {
      const g = new Float64Array(this.f.length * 2);
      g.set(this.f);
      this.f = g;
    }
    const o = this.n++ * 4;
    this.f[o] = c.x;
    this.f[o + 1] = c.y;
    this.f[o + 2] = c.z;
    this.f[o + 3] = c.foot ?? c.R;
    if (this.f[o + 3] > this.far) this.far = this.f[o + 3];
  }
}

export function costOf(d, r, form) {
  const a = r * r,
    k = (15 / Math.max(8, d)) ** 2;
  if (form === 'massive') return clamp(2600 * a * k, 85, 3300);
  if (form === 'crust') return clamp(1000 * a * k, 60, 2200);
  if (form === 'table') return clamp(8500 * a * k, 970, 8000);
  if (form === 'whorl') return clamp(6500 * a * Math.sqrt(k), 360, 8000);
  if (form === 'corymb') return d > 26 ? 30 + 380 * a : 40 + 4600 * a * k;
  if (form === 'branch' || form === 'hispid')
    return d < 16 ? Math.min(7000, 100 + 6000 * a) : Math.min(3000, 100 + (d < 24 ? 2200 : 1400) * a);
  return d < 16 ? Math.min(1900, 300 + 2600 * a) : Math.min(1500, 150 + 800 * a);
}

export class Seats {
  constructor(rock) {
    this.rock = rock;
    this.list = [];
    this.grid = new Map();
    this.spent = 0;
    this.dense = [];
    this.bi = 0;
    this.bj = 0;
    this.bk = 0;
    this.ni = 0;
    this.nj = 0;
    this.nk = 0;
    this.wild = false;
  }
  key(i, j, k) {
    return ((i + 512) * 1024 + (j + 512)) * 1024 + (k + 512);
  }
  put(c) {
    const i = Math.floor(c.x / 2),
      j = Math.floor(c.y / 2),
      k = Math.floor(c.z / 2),
      key = this.key(i, j, k);
    let a = this.grid.get(key);
    if (!a) {
      this.grid.set(key, (a = new Cell(i, j, k)));
      this.index(a);
    }
    a.push(c);
  }
  index(c) {
    if (this.wild) return;
    const { i, j, k } = c;
    if (!(i >= -400 && i < 400 && j >= -400 && j < 400 && k >= -400 && k < 400)) {
      this.wild = true;
      return;
    }
    if (
      i < this.bi ||
      j < this.bj ||
      k < this.bk ||
      i >= this.bi + this.ni ||
      j >= this.bj + this.nj ||
      k >= this.bk + this.nk
    ) {
      const bi = this.ni ? Math.min(this.bi, i - 4) : i - 8,
        bj = this.nj ? Math.min(this.bj, j - 4) : j - 8,
        bk = this.nk ? Math.min(this.bk, k - 4) : k - 8;
      const ni = (this.ni ? Math.max(this.bi + this.ni, i + 5) : i + 9) - bi,
        nj = (this.nj ? Math.max(this.bj + this.nj, j + 5) : j + 9) - bj,
        nk = (this.nk ? Math.max(this.bk + this.nk, k + 5) : k + 9) - bk;
      const D = new Array(ni * nj * nk).fill(undefined);
      for (const q of this.grid.values()) D[((q.i - bi) * nj + q.j - bj) * nk + q.k - bk] = q;
      this.dense = D;
      this.bi = bi;
      this.bj = bj;
      this.bk = bk;
      this.ni = ni;
      this.nj = nj;
      this.nk = nk;
    } else this.dense[((i - this.bi) * this.nj + j - this.bj) * this.nk + k - this.bk] = c;
  }
  cell(i, j, k) {
    if (this.wild) return this.grid.get(this.key(i, j, k));
    i -= this.bi;
    j -= this.bj;
    k -= this.bk;
    return i >= 0 && j >= 0 && k >= 0 && i < this.ni && j < this.nj && k < this.nk
      ? this.dense[(i * this.nj + j) * this.nk + k]
      : undefined;
  }
  near(x, y, z, r) {
    const out = [],
      s = 2;
    for (let i = Math.floor((x - r) / s); i <= Math.floor((x + r) / s); i++)
      for (let j = Math.floor((y - r) / s); j <= Math.floor((y + r) / s); j++)
        for (let k = Math.floor((z - r) / s); k <= Math.floor((z + r) / s); k++) {
          const a = this.cell(i, j, k);
          if (a) for (const c of a.a) out.push(c);
        }
    return out;
  }
  room(x, y, z) {
    let b = 3;
    for (const c of this.near(x, y, z, 3)) b = Math.min(b, Math.hypot(c.x - x, c.y - c.lift - y, c.z - z) - c.R);
    return b;
  }
  nearest(x, y, z) {
    let b = 9,
      w = null;
    for (const c of this.near(x, y, z, 3)) {
      const d = Math.hypot(c.x - x, c.y - y, c.z - z) - c.R;
      if (d < b) {
        b = d;
        w = c;
      }
    }
    return w;
  }
  custom(o) {
    const rock = this.rock,
      sp = typeof o.sp === 'string' ? SP[o.sp] : o.sp,
      F = SPECIES[sp];
    if (!F) return null;
    const seed = (o.seed ?? hash(this.list.length, 77, Math.round(o.x * 10))) & 0xffffff;
    let { x, y, z, nx, ny, nz } = o;
    for (let it = 0; it < 3; it++) {
      const dd = clamp(rock(x, y, z), -0.4, 0.4);
      x -= nx * dd;
      y -= ny * dd;
      z -= nz * dd;
    }
    const tilt = o.tilt ?? 1;
    let ax = nx * tilt,
      ay = ny * tilt + (1 - tilt),
      az = nz * tilt;
    {
      const l = Math.hypot(ax, ay, az) || 1;
      ax /= l;
      ay /= l;
      az /= l;
    }
    frameOf(ax, ay, az, fr);
    const R = o.R,
      hh = o.hh ?? R * 0.5;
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
      seed,
      lift: 0,
      R,
      hh,
      dist: o.dist ?? 20,
      ao: o.ao ?? 0.9,
      sky: o.sky ?? 0.8,
      expo: o.expo ?? 0.7,
      clone: o.clone || 0,
      hmax: 9,
      habit: 0.5,
      wear: 0.2,
      fuse: 0,
      look: o.look,
      grow: o.grow,
      vigor: 1,
      life: 1,
      lx: 0,
      ly: 1,
      lz: 0,
      custom: true,
      layer: o.layer || 0,
      foot: o.foot ?? R,
      r: new Float32Array(K).fill(R),
      con: new Float32Array(K),
      gnd: new Float32Array(K * G),
      lit: new Float32Array(K).fill(0.8),
    };
    c.den = o.den ?? 0.8;
    c.orad = o.orad ?? R * 0.8;
    const oc = o.oc || [x + ax * hh * 0.5, y + ay * hh * 0.5, z + az * hh * 0.5];
    c.ox = oc[0];
    c.oy = oc[1];
    c.oz = oc[2];
    this.put(c);
    this.list.push(c);
    this.spent += o.cost || 0;
    return c;
  }
  part(o) {
    const sp = typeof o.sp === 'string' ? SP[o.sp] : o.sp;
    const c = {
      ...o,
      sp,
      F: SPECIES[sp],
      ux: 1,
      uy: 0,
      uz: 0,
      vx: 0,
      vy: 0,
      vz: 1,
      lx: 0,
      ly: 1,
      lz: 0,
      hmax: 9,
      lift: 0,
      vigor: 1,
      life: 1,
      custom: true,
      part: true,
      r: new Float32Array(K).fill(o.R),
      con: new Float32Array(K),
      gnd: new Float32Array(K * G),
      lit: new Float32Array(K).fill(0.8),
    };
    if (o.foot) this.put(c);
    this.list.push(c);
    this.spent += o.cost || 0;
    return c;
  }
  free(x, y, z, floor = -Infinity) {
    let b = 3;
    const i0 = Math.floor((x - 3) / 2),
      i1 = Math.floor((x + 3) / 2),
      j0 = Math.floor((y - 3) / 2),
      j1 = Math.floor((y + 3) / 2),
      k0 = Math.floor((z - 3) / 2),
      k1 = Math.floor((z + 3) / 2);
    const ci = Math.floor(x / 2),
      cj = Math.floor(y / 2),
      ck = Math.floor(z / 2),
      home = this.cell(ci, cj, ck);
    if (home) {
      const f = home.f;
      for (let o = 0, e = home.n * 4; o < e; o += 4) {
        const dx = f[o] - x,
          dy = f[o + 1] - y,
          dz = f[o + 2] - z,
          t = b + f[o + 3];
        if (t < 0) continue;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > t * t * (1 + EPS) + 1e-12) continue;
        const d = Math.hypot(dx, dy, dz) - f[o + 3];
        if (d < b) {
          b = d;
          if (d < floor) return d;
        }
      }
    }
    for (let i = i0; i <= i1; i++) {
      const ex = i * 2 - x > 0 ? i * 2 - x : x - i * 2 - 2 > 0 ? x - i * 2 - 2 : 0;
      for (let j = j0; j <= j1; j++) {
        const ey = j * 2 - y > 0 ? j * 2 - y : y - j * 2 - 2 > 0 ? y - j * 2 - 2 : 0;
        for (let k = k0; k <= k1; k++) {
          const cell = this.cell(i, j, k);
          if (!cell || !cell.n || cell === home) continue;
          const ez = k * 2 - z > 0 ? k * 2 - z : z - k * 2 - 2 > 0 ? z - k * 2 - 2 : 0,
            tc = b + cell.far;
          if (tc < 0 || ex * ex + ey * ey + ez * ez > tc * tc * (1 + EPS) + 1e-9) continue;
          const f = cell.f;
          for (let o = 0, e = cell.n * 4; o < e; o += 4) {
            const dx = f[o] - x,
              dy = f[o + 1] - y,
              dz = f[o + 2] - z,
              t = b + f[o + 3];
            if (t < 0) continue;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 > t * t * (1 + EPS) + 1e-12) continue;
            const d = Math.hypot(dx, dy, dz) - f[o + 3];
            if (d < b) {
              b = d;
              if (d < floor) return d;
            }
          }
        }
      }
    }
    return b;
  }
  add(o) {
    const rock = this.rock,
      sp = typeof o.sp === 'string' ? SP[o.sp] : o.sp,
      F = SPECIES[sp];
    if (!F) return null;
    const seed = (o.seed ?? hash(this.list.length, 77, Math.round(o.x * 10))) & 0xffffff,
      rng = new Rng(seed);
    let { x, y, z, nx, ny, nz } = o;
    for (let it = 0; it < 3; it++) {
      const dd = clamp(rock(x, y, z), -0.4, 0.4);
      x -= nx * dd;
      y -= ny * dd;
      z -= nz * dd;
    }
    const tilt = F.layer
      ? 0
      : (o.tilt ??
        Math.min(1, F.tilt + (F.form === 'crust' || F.form === 'massive' ? 0 : 0.3) * (1 - sstep(0.1, 0.8, ny))));
    let ax = nx * tilt,
      ay = ny * tilt + (1 - tilt),
      az = nz * tilt;
    {
      const l = Math.hypot(ax, ay, az) || 1;
      ax /= l;
      ay /= l;
      az /= l;
    }
    frameOf(ax, ay, az, fr);
    const want = o.R,
      lift = F.layer === 1 ? (o.lift ?? clamp(want * rng.range(0.26, 0.36), 0.18, 0.5)) : 0;
    if (F.layer === 1 && rock(x, y + lift + 0.35, z) < 0.3) return null;
    const c = {
      x,
      y: y + lift,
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
      seed,
      lift,
      dist: o.dist ?? 20,
      ao: o.ao ?? 0.9,
      sky: o.sky ?? 0.8,
      expo: o.expo ?? 0.7,
      clone: o.clone || 0,
      hmax: o.hmax ?? 9,
      pig: o.pig,
      tall: o.tall,
      head: o.head || 0,
      gain: o.gain,
      jit: o.jit,
      gd: o.gd,
      habit: o.habit,
      wear: o.wear ?? 0.3,
      fuse: o.fuse ?? (o.clone ? 1 : 0),
      look: o.look,
      grow: o.grow,
      vigor: o.vigor ?? 1.2,
      life: o.life,
      r: new Float32Array(K),
      con: new Float32Array(K),
      gnd: new Float32Array(K * G),
      lit: new Float32Array(K),
    };
    const ph = rng.range(0, 50),
      irr = F.form === 'massive' ? 0.25 : 0.3,
      ov = o.overlap ?? 0.1;
    let nn = 0;
    if (F.layer !== 1) {
      const rr = want + 1.5,
        far = Math.max(0, want) * (1 + irr) * (F.layer ? 1.4 : 1) + 1e-6;
      const i0 = Math.floor((x - rr) / 2),
        i1 = Math.floor((x + rr) / 2),
        j0 = Math.floor((y - rr) / 2),
        j1 = Math.floor((y + rr) / 2),
        k0 = Math.floor((z - rr) / 2),
        k1 = Math.floor((z + rr) / 2);
      for (let i = i0; i <= i1; i++)
        for (let j = j0; j <= j1; j++)
          for (let k = k0; k <= k1; k++) {
            const cell = this.cell(i, j, k);
            if (!cell) continue;
            const L = cell.a;
            for (let m = 0; m < L.length; m++) {
              const q = L[m];
              if (!(q.custom ? !q.layer && F.layer === 0 : q.F.layer === F.layer)) continue;
              const e =
                o.kin !== undefined && q.clone && q.clone === c.clone
                  ? o.kin
                  : q.clone && q.clone === c.clone && ov > 0
                    ? ov + 0.1
                    : ov;
              const t = (q.foot ?? q.R) - e;
              if (!(t > 0)) continue;
              const dx = q.x - c.x,
                dy = q.y - c.y,
                dz = q.z - c.z,
                reach = t + far;
              if (dx * dx + dy * dy + dz * dz > reach * reach * (1 + EPS)) continue;
              if (nn * 7 === NB.length) {
                const g = new Float64Array(NB.length * 2);
                g.set(NB);
                NB = g;
                RAY = new Int32Array(RAY.length * 2);
              }
              const w = nn++ * 7;
              NB[w] = q.x;
              NB[w + 1] = q.y;
              NB[w + 2] = q.z;
              NB[w + 3] = t;
              NB[w + 4] = t * t * (1 - EPS);
              NB[w + 5] = t * t * (1 + EPS);
              NB[w + 6] = e;
            }
          }
    }
    const tol = o.tol ?? (F.form === 'crust' ? 0.8 : F.form === 'massive' ? 0.8 : 1.3);
    let lx = 0,
      ly = 1,
      lz = 0;
    const st = Math.max(0.08, want / 6);
    for (let k = 0; k < K; k++) {
      const dx = c.ux * COS[k] + c.vx * SIN[k],
        dy = c.uy * COS[k] + c.vy * SIN[k],
        dz = c.uz * COS[k] + c.vz * SIN[k];
      const open = sat(
        0.5 + rock(c.x + dx * 0.6 + ax * 0.25, c.y + dy * 0.6 + ay * 0.25 + 0.2, c.z + dz * 0.6 + az * 0.25) * 1.6,
      );
      lx += dx * open * 0.25;
      lz += dz * open * 0.25;
      ly += dy * open * 0.25;
      let lim = want * (1 + irr * noise(COS[k] * 1.3 + ph, SIN[k] * 1.3, ph * 0.7));
      if (F.layer) lim *= clamp(1 + 0.4 * (dx * nx + dz * nz), 0.6, 1.4);
      let s = st,
        gh = 0,
        nr = 0;
      for (let w = 0; w < nn * 7; w += 7) {
        const ex = NB[w] - c.x,
          ey = NB[w + 1] - c.y,
          ez = NB[w + 2] - c.z,
          al = ex * dx + ey * dy + ez * dz,
          t = NB[w + 3] + 1e-6;
        const u = al < 0 ? 0 : al > lim ? lim : al,
          fx = ex - dx * u,
          fy = ey - dy * u,
          fz = ez - dz * u;
        if (fx * fx + fy * fy + fz * fz <= t * t * (1 + EPS)) RAY[nr++] = w;
      }
      for (; s < lim; s += st) {
        const px = c.x + dx * s,
          py = c.y + dy * s,
          pz = c.z + dz * s;
        if (F.layer === 0) {
          const dd = rock(px + ax * gh, py + ay * gh, pz + az * gh);
          gh -= dd;
          if (Math.abs(dd) > 0.35 + st * (o.tol ? 1.6 : 1) || Math.abs(gh) > 0.2 + s * tol) {
            s -= st * 0.5;
            break;
          }
        } else if (rock(px, py + 0.03, pz) < (F.layer === 1 ? 0.06 : 0)) {
          s -= st * 0.6;
          break;
        }
        let hit = false;
        let e = ov;
        for (let m = 0; m < nr; m++) {
          const w = RAY[m],
            ex = NB[w] - px,
            ey = NB[w + 1] - py,
            ez = NB[w + 2] - pz,
            d2 = ex * ex + ey * ey + ez * ez;
          if (d2 > NB[w + 5]) continue;
          if (d2 < NB[w + 4] || Math.hypot(ex, ey, ez) < NB[w + 3]) {
            e = NB[w + 6];
            hit = true;
            break;
          }
        }
        if (hit) {
          c.con[k] = e < 0 ? 0 : 0.01;
          break;
        }
      }
      c.r[k] = Math.max(0.03, Math.min(s, lim));
    }
    {
      R0.set(c.r);
      for (let k = 0; k < K; k++) c.r[k] = 0.5 * R0[k] + 0.25 * (R0[(k + 1) % K] + R0[(k + K - 1) % K]);
    }
    let a2 = 0,
      mn = 9;
    for (let k = 0; k < K; k++) {
      a2 += c.r[k] * c.r[k];
      mn = Math.min(mn, c.r[k]);
    }
    c.R = Math.sqrt(a2 / K);
    if (c.R < (o.minR ?? Math.min(0.15, want * 0.5))) return null;
    if (F.layer === 1 && (c.R < want * 0.65 || mn < want * 0.3)) return null;
    if (F.layer === 2 && c.R < want * 0.3) return null;
    {
      const ll = Math.hypot(lx, ly, lz);
      lx /= ll;
      ly /= ll;
      lz /= ll;
    }
    c.lx = lx * c.ux + ly * c.uy + lz * c.uz;
    c.ly = lx * ax + ly * ay + lz * az;
    c.lz = lx * c.vx + ly * c.vy + lz * c.vz;
    c.hh = F.layer
      ? 0.12
      : Math.min(c.hmax, F.form === 'corymb' ? 0.1 + 0.23 * Math.max(0, c.R - 0.15) : c.R * F.h * 0.85 * (o.hk || 1));
    c.den = DENS[F.form];
    c.orad = F.layer ? c.R * 0.8 : Math.max(c.R * 0.85, c.hh * 0.55);
    const oh = F.layer ? 0 : c.hh * 0.45;
    c.ox = c.x + ax * oh;
    c.oy = c.y + ay * oh;
    c.oz = c.z + az * oh;
    if (F.layer === 2) {
      let cu = 0,
        cv = 0;
      for (let k = 0; k < K; k++) {
        cu += COS[k] * c.r[k];
        cv += SIN[k] * c.r[k];
      }
      const oa = Math.atan2(cv, cu),
        ox = Math.cos(oa),
        oz = Math.sin(oa);
      c.fx = oa;
      for (let j = 0; j < 8; j++)
        for (let i = 0; i < 10; i++) {
          const hh = (j - 2) * 0.07,
            sd = (i - 4.5) * 0.08;
          const at = (d) => {
            const u = ox * d - oz * sd,
              v = oz * d + ox * sd;
            return rock(c.x + c.ux * u + c.vx * v, c.y + hh, c.z + c.uz * u + c.vz * v);
          };
          let d = 0.3,
            found = 9;
          for (let it = 0; it < 14; it++) {
            const q = at(d);
            if (q < 0.01) {
              found = d;
              break;
            }
            d -= Math.max(q, 0.03);
            if (d < -0.5) break;
          }
          if (found === 0.3) {
            for (let it = 0; it < 8 && at(found) < 0.01; it++) found += 0.05;
          }
          c.gnd[j * 10 + i] = found;
        }
      c.lit.fill(0.8);
    } else
      for (let k = 0; k < K; k++) {
        const dx = c.ux * COS[k] + c.vx * SIN[k],
          dy = c.uy * COS[k] + c.vy * SIN[k],
          dz = c.uz * COS[k] + c.vz * SIN[k];
        const rr = c.r[k] + 0.15,
          hh = F.layer ? 0.05 : Math.min(0.3, 0.1 + c.R * 0.5);
        const px0 = c.x + dx * rr + ax * hh,
          py0 = c.y + dy * rr + ay * hh,
          pz0 = c.z + dz * rr + az * hh;
        c.lit[k] = sat(
          0.5 * sat(rock(px0, py0, pz0) / 0.25) +
            0.5 * sat(rock(px0 + ax * 0.2, py0 + ay * 0.2 + 0.2, pz0 + az * 0.2) / 0.45),
        );
        let gh = F.layer === 1 ? -lift : 0;
        for (let j = 0; j < G; j++) {
          const s = (c.r[k] * j) / (G - 1),
            px = c.x + dx * s,
            py = c.y + dy * s,
            pz = c.z + dz * s;
          if (F.layer === 0) {
            if (j > 0) {
              const prev = gh;
              for (let it = 0; it < 2; it++) gh -= clamp(rock(px + ax * gh, py + ay * gh, pz + az * gh), -0.3, 0.3);
              const m = (c.r[k] / (G - 1)) * 0.8 + 0.01;
              gh = clamp(gh, prev - m, prev + m);
            }
          } else if (s < 0.7) {
            let h = 0;
            for (let it = 0; it < 10; it++) {
              const dd = rock(px, py + h, pz);
              if (dd < 0.01 || h < -0.8) break;
              h -= Math.max(dd, 0.04);
            }
            gh = Math.max(h, -0.8);
          }
          c.gnd[k * G + j] = gh;
        }
      }
    this.put(c);
    this.list.push(c);
    this.spent += costOf(c.gd || c.dist, c.R, F.form) * (o.costK ?? 1);
    return c;
  }
  pack() {
    const n = this.list.length,
      D = new Float32Array(n * STRIDE),
      X = new Float32Array(n * XW);
    this.list.forEach((c, m) => {
      const b = m * STRIDE;
      for (let q = 0; q < PACKED.length; q++) D[b + PACKI[q]] = c[PACKED[q]];
      D[b + H.id] = m;
      D[b + H.age] = 24;
      if (c.pig !== undefined) {
        D[b + 31] = c.pig + 1;
        D[b + 34] = c.gain ?? 1;
        D[b + 35] = c.jit || 0;
      }
      D[b + H.light] = c.sky;
      D[b + H.life] = c.life ?? clamp(c.R / c.F.rmax, 0.3, 1);
      D[b + H.fx] = c.fx || 0;
      D.set(c.r, b + O_R);
      D.set(c.con, b + O_C);
      D.set(c.gnd, b + O_G);
      D.set(c.lit, b + O_L);
      if (c.custom) {
        X.set([c.hh, c.ox, c.oy, c.oz, c.R, 0, -1, 0.5, 0.2, 0, 0, 1, 0, 0.5, 0.3, 0], m * XW);
        return;
      }
      const rr = c.R + 1.5;
      let no = 0;
      const i0 = Math.floor((c.x - rr) / 2),
        i1 = Math.floor((c.x + rr) / 2),
        j0 = Math.floor((c.y - rr) / 2),
        j1 = Math.floor((c.y + rr) / 2),
        k0 = Math.floor((c.z - rr) / 2),
        k1 = Math.floor((c.z + rr) / 2);
      for (let i = i0; i <= i1; i++)
        for (let j = j0; j <= j1; j++)
          for (let k = k0; k <= k1; k++) {
            const cell = this.cell(i, j, k);
            if (!cell) continue;
            const L = cell.a;
            for (let n2 = 0; n2 < L.length; n2++) {
              const q = L[n2];
              if (q === c || !q.den) continue;
              const ex = q.ox - c.ox,
                ey = q.oy - c.oy,
                ez = q.oz - c.oz,
                t = q.orad * 3.5 + c.R * 0.6 + 1e-6;
              if (t > 0 && ex * ex + ey * ey + ez * ez > t * t * (1 + EPS)) continue;
              const d = Math.max(q.orad * 0.5, Math.hypot(ex, ey, ez) - c.R * 0.6);
              if (d > q.orad * 3.5) continue;
              const w = (q.orad / d) ** 2 * Math.min(1, q.den);
              let s = no;
              while (s > 0 && (w - OW[s - 1] || OQ[s - 1].seed - q.seed) > 0) s--;
              if (s >= OCC) continue;
              for (let m = no < OCC ? no : OCC - 1; m > s; m--) {
                OW[m] = OW[m - 1];
                OQ[m] = OQ[m - 1];
              }
              OW[s] = w;
              OQ[s] = q;
              if (no < OCC) no++;
            }
          }
      for (let k = 0; k < no; k++) {
        const q = OQ[k],
          o = b + O_O + k * 5;
        D[o] = q.ox;
        D[o + 1] = q.oy;
        D[o + 2] = q.oz;
        D[o + 3] = q.orad;
        D[o + 4] = q.den;
        OQ[k] = null;
      }
      const habit = c.habit ?? (hash(c.clone || c.seed, 811, 3) & 0xffff) / 65536;
      X.set(
        [
          Math.max(0.05, c.hh),
          c.x + c.ax * c.hh * 0.5,
          c.y + c.ay * c.hh * 0.5,
          c.z + c.az * c.hh * 0.5,
          Math.hypot(c.R, c.hh * 0.5),
          c.R * 0.3,
          -1,
          habit,
          c.wear,
          c.fuse,
          0,
          1,
          c.clone % 1000,
          0.5,
          0.3,
          c.head,
        ],
        m * XW,
      );
    });
    return { D, X, n };
  }
}
