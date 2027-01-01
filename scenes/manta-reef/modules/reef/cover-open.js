import { K as NS, G as NG, H, STRIDE, O_R, O_C, O_G, O_L, O_O, OCC, TABLE, COS, SIN } from './corals/site.js';
import { SPECIES, SP } from './corals/species.js';
import { Rng, hash, noise, fbm, clamp, sat, sstep, mix, frameOf, TAU } from './corals/util.js';
import { XW, PLAN } from './grown/plan.js';
import { SOFT } from './grown/softseats.js';
import { dressStations, holds } from './cover-station.js';
import { GONE, MID, FULL, ARBOR, LEAD, HEADS, HERO, varyHeads } from './cover-heads.js';

export const OPEN = {
  on: true,
  open: 0,
  scale: 4,
  low: 0.7,
  cell: 3.5,
  lead: 1,
  second: 0.3,
  apart: 2.2,
  mix: { head: 1.0, plate: 2.0, thicket: 1.6, rose: 0 },
  leadTo: 15,
  leadMax: 12,
  slope: 0.2,
  headMax: 0.85,
  big: [0.45, 0.65],
  plate: [0.6, 0.9],
  thicket: [0.7, 1.1],
  ring: 0.15,
  seen: 1.5,
  even: 0,
  fuller: 0,
  gap: 0,
  tables: 1,
  tableR: 0.55,
  thin: 0,
  swell: 1,
  far: 40,
  near: 20,
  mid: 12,
  nearTris: 0.9e6,
  thrift: 1.15,
  fine: 7,
  lens: 5.2,
  leadLens: 4.2,
  below: -0.35,
};

export const KEEP = { cam: 1.0, drop: 0.8 };

export const HELD = [
  [-5.75, -9.89, -2.75, 1.0],
  [9.75, -9.01, 2.5, 1.1],
  [0, -13.1, -9.5, 0.9],
  [-4.75, -11.23, -8.75, 1.0],
  [-7, -10.76, -13.75, 1.0],
  ...[
    [-2.48, -12.51, -9.67],
    [-6.62, -7.86, 0.43],
    [-0.97, -12.99, -9.4],
    [-4.99, -10.3, -2],
    [8.53, -11.04, 8.26],
    [8.8, -9.11, -2.33],
    [-4.31, -12.57, -12.07],
    [1.59, -13.17, -8.96],
    [-4.7, -11.18, -1.01],
    [10.13, -10.19, 8.49],
    [3.8, -11.59, -12.83],
    [4.02, -14.52, -9.23],
    [6.74, -10.51, -2],
    [1.59, -12.58, -10.19],
    [-8.57, -10.32, -11.37],
    [-5.07, -10.12, -0.17],
  ].map((p) => [...p, 0.6]),
];

const AT = [4.5, 6, 9, 9.4, 10, 13, 16.5, 17, 24];
const COST = {
  branch: [29000, 14700, 11900, 11900, 2100, 2100, 2100, 750, 600],
  hispid: [24000, 12900, 12900, 12900, 2000, 2000, 2000, 790, 600],
  bush: [8600, 4600, 4000, 4000, 900, 840, 800, 300, 270],
  column: [9000, 8000, 8000, 8000, 950, 920, 900, 400, 400],
  corymb: [40000, 19600, 8200, 6000, 4200, 2500, 1500, 1300, 600],
  massive: [2600, 2600, 2400, 2300, 2200, 1400, 900, 700, 350],
  crust: [2000, 1600, 900, 850, 800, 450, 300, 270, 180],
  whorl: [5400, 5200, 4500, 4300, 4100, 3200, 2300, 2100, 1300],
  shelf: [5700, 3600, 1000, 900, 800, 340, 250, 200, 160],
  table: [15000, 14000, 10000, 9000, 6000, 3800, 2800, 1600, 900],
};
const MIDC = { branch: 5700, hispid: 4300, bush: 2150 };
const cost = (f, R, d, mid) => {
  const A = Math.PI * R * R;
  if (mid && MIDC[f]) return MIDC[f] * A;
  const C = COST[f] || COST.corymb;
  let k = 0;
  while (k < AT.length - 2 && d > AT[k + 1]) k++;
  return (C[k] + (C[k + 1] - C[k]) * sat((d - AT[k]) / (AT[k + 1] - AT[k]))) * A + 100;
};

const u01 = (a, b, c = 0) => (hash(a, b, c + 3301) & 0xffffff) / 16777216;
const key2 = (i, j) => (i + 1024) * 4096 + j + 1024;
const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
class Bins {
  constructor(s) {
    this.s = s;
    this.m = new Map();
  }
  add(c) {
    const k = key2(Math.floor(c.x / this.s), Math.floor(c.z / this.s));
    let l = this.m.get(k);
    if (!l) this.m.set(k, (l = []));
    l.push(c);
  }
  each(x, z, r, fn) {
    const s = this.s;
    for (let i = Math.floor((x - r) / s); i <= Math.floor((x + r) / s); i++)
      for (let j = Math.floor((z - r) / s); j <= Math.floor((z + r) / s); j++) {
        const l = this.m.get(key2(i, j));
        if (l) for (let q = 0; q < l.length; q++) fn(l[q]);
      }
  }
}

export function pathRoom(film, bodies, k = KEEP) {
  const CELL = 3,
    bins = new Map(),
    S = [];
  const put = (p, reach) => {
    for (let i = Math.floor((p[0] - reach) / CELL); i <= Math.floor((p[0] + reach) / CELL); i++)
      for (let j = Math.floor((p[2] - reach) / CELL); j <= Math.floor((p[2] + reach) / CELL); j++) {
        const q = key2(i, j);
        let l = bins.get(q);
        if (!l) bins.set(q, (l = []));
        l.push(p);
      }
  };
  const n = Math.max(60, Math.round(film.DURATION * 4));
  for (let i = 0; i < n; i++) {
    const t = ((i + 0.5) / n) * film.DURATION,
      c = film.cameraAt(t),
      p = c.position;
    put([p[0], p[1], p[2], -1], k.cam + 4);
    let B = [];
    try {
      B = (bodies && bodies(t)) || [];
    } catch {
      B = [];
    }
    let fx = c.target[0] - p[0],
      fy = c.target[1] - p[1],
      fz = c.target[2] - p[2];
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl;
    fy /= fl;
    fz /= fl;
    for (const b of B) {
      if (!b || !b.pos) continue;
      const m = b.pos,
        sp = b.span || 3.6;
      put([m[0], m[1], m[2], sp * 0.5], sp * 0.5 + 3.5);
      if (i % 3) continue;
      const ex = m[0] - p[0],
        ey = m[1] - p[1],
        ez = m[2] - p[2],
        L = Math.hypot(ex, ey, ez) || 1;
      if (L > 1 && (ex * fx + ey * fy + ez * fz) / L > 0.6) S.push(p[0], p[1], p[2], ex / L, ey / L, ez / L, L, sp);
    }
  }
  return (x, y, z, r) => {
    let c = 99;
    r = Math.min(r, 1.5);
    for (const p of bins.get(key2(Math.floor(x / CELL), Math.floor(z / CELL))) || []) {
      const dx = x - p[0],
        dz = z - p[2];
      let lim;
      if (p[3] < 0) {
        if (y > p[1] + k.cam) continue;
        const h = Math.max(0, Math.sqrt(dx * dx + dz * dz) - r);
        if (h > k.cam + 1.5) continue;
        lim = h < k.cam ? p[1] - Math.sqrt(k.cam * k.cam - h * h) : p[1] + (h - k.cam) * 1.5;
      } else {
        if (y > p[1] + 1) continue;
        const h = Math.sqrt(dx * dx + dz * dz) - r - p[3];
        if (h > 1.5) continue;
        lim = p[1] - k.drop + Math.max(0, h) * 1.5;
      }
      if (lim < c) c = lim;
    }
    let room = Math.min(9, c - y);
    for (let i = 0; i < S.length; i += 8) {
      const ex = x - S[i],
        ey = y - S[i + 1],
        ez = z - S[i + 2],
        L = S[i + 6],
        a = ex * S[i + 3] + ey * S[i + 4] + ez * S[i + 5];
      if (a < 0.8 || a > L + 6) continue;
      const q = a / L,
        qx = ex - S[i + 3] * a,
        qy = ey - S[i + 4] * a,
        qz = ez - S[i + 5] * a,
        sp = S[i + 7];
      if (qy > sp * 0.5 * q + 0.3 || Math.sqrt(qx * qx + qz * qz) > sp * 0.5 * Math.max(q, 0.4) + r * 0.4) continue;
      room = Math.min(room, -(sp * 0.22 * q + 0.1) - qy);
    }
    return room;
  };
}

export function filmShow(film, T, n = 36) {
  const cams = [],
    field = T.monument?.field;
  for (let i = 0; i < n; i++) {
    const c = film.cameraAt(((i + 0.5) / n) * film.DURATION),
      p = c.position,
      t = c.target;
    let fx = t[0] - p[0],
      fy = t[1] - p[1],
      fz = t[2] - p[2];
    const l = Math.hypot(fx, fy, fz) || 1;
    fx /= l;
    fy /= l;
    fz /= l;
    let rx = -fz,
      rz = fx;
    const rl = Math.hypot(rx, rz) || 1;
    rx /= rl;
    rz /= rl;
    cams.push([
      p[0],
      p[1],
      p[2],
      fx,
      fy,
      fz,
      rx,
      rz,
      -rz * fy,
      rz * fx - rx * fz,
      rx * fy,
      Math.tan((c.fovY * Math.PI) / 360),
    ]);
  }
  const clear = (c, x, y, z) => {
    const dx = x - c[0],
      dy = y - c[1],
      dz = z - c[2],
      L = Math.hypot(dx, dy, dz);
    for (let t = 1; t < L - 1.2;) {
      const k = t / L,
        px = c[0] + dx * k,
        py = c[1] + dy * k,
        pz = c[2] + dz * k;
      const d = Math.min(T.sdf(px, py, pz), field ? field.sdf(px, py, pz) : 9);
      if (d < 0.05) return false;
      t += Math.max(0.3, d);
    }
    return true;
  };
  const cache = new Map();
  return (x, y, z) => {
    const key = (Math.floor(x / 1.5) + 512) * 1048576 + (Math.floor(y / 1.5) + 512) * 1024 + Math.floor(z / 1.5) + 512;
    let r = cache.get(key);
    if (r) return r;
    const hits = [];
    for (const c of cams) {
      const dx = x - c[0],
        dy = y - c[1],
        dz = z - c[2],
        f = dx * c[3] + dy * c[4] + dz * c[5];
      if (f < 3 || f > 30) continue;
      const sx = Math.abs(dx * c[6] + dz * c[7]) / (f * c[11] * 1.78),
        sy = Math.abs(dx * c[8] + dy * c[9] + dz * c[10]) / (f * c[11]);
      if (sx > 1 || sy > 1) continue;
      hits.push([(1 - sstep(0.7, 1, sx)) * (1 - sstep(0.75, 1.02, sy)) * sstep(3, 6, f) * (1 - sstep(14, 28, f)), c]);
    }
    hits.sort((a, b) => b[0] - a[0]);
    r = { w: 0, up: 0, low: 9, d: 99 };
    let sum = 0,
      tried = 0;
    for (const c of cams) {
      const dx = x - c[0],
        dy = y - c[1],
        dz = z - c[2],
        f = dx * c[3] + dy * c[4] + dz * c[5];
      if (f < 1 || f > 16) continue;
      if (
        Math.abs(dx * c[6] + dz * c[7]) > f * c[11] * 1.78 + 1 ||
        Math.abs(dx * c[8] + dy * c[9] + dz * c[10]) > f * c[11] + 1
      )
        continue;
      const h = Math.hypot(dx, dz) || 0.1;
      r.low = Math.min(r.low, -dy / h);
      r.d = Math.min(r.d, Math.hypot(h, dy));
    }
    for (let i = 0; i < hits.length && tried < 4; i += 2) {
      const [w, c] = hits[i];
      if (w < 0.05) break;
      tried++;
      if (!clear(c, x, y + 0.6, z)) continue;
      if (!sum) r.up = c[1] - y;
      sum += w;
    }
    r.w = sat(sum / 2);
    cache.set(key, r);
    return r;
  };
}

export function openFloor(T, D, n, X, env = {}, o = OPEN) {
  const t0 = performance.now(),
    st = { gone: 0, heads: 0, stag: 0, members: 0, apart: 0, tables: 0, plates: 0, roses: 0, n: 0 };
  if (!o.on) return st;
  const rock = T.rockSdf || T.sdf,
    sandH = T.sandHeight || (() => -99);
  const rmean = (i) => {
    let s = 0;
    for (let k = 0; k < NS; k++) s += D[i * STRIDE + O_R + k] ** 2;
    return Math.sqrt(s / NS);
  };
  const heldB = new Bins(2);
  HELD.forEach((q, i) => heldB.add({ x: q[0], y: q[1], z: q[2], r: q[3], small: i >= 5 }));
  for (const q of env.keep || []) heldB.add({ x: q[0], y: q[1], z: q[2], r: q[3] + 0.3, kept: true });
  for (const q of SOFT) heldB.add({ x: q[0], y: q[1], z: q[2], r: q[3] + 0.15, small: q[3] < 0.5 });
  for (const a of env.attach || [])
    if (a.pos)
      heldB.add({
        x: a.pos[0],
        y: a.pos[1],
        z: a.pos[2],
        r: Math.min(0.5, (a.size || 0.4) * 0.4) + 0.1,
        small: (a.size || 0.4) < 0.6,
      });
  for (const a of env.anchors || []) heldB.add({ x: a.x, y: NaN, z: a.z, r: (a.size || 0.6) * 0.6 + 0.2, kept: true });
  const isHeld = (c, r, lead = false) => {
    let h = false;
    heldB.each(c.x, c.z, 3, (q) => {
      if (
        !h &&
        (q.y === q.y ? dist3(c, q) : Math.hypot(c.x - q.x, c.z - q.z)) <
          (lead && q.small ? q.r * 0.5 + r * 0.6 : q.r + r)
      )
        h = true;
    });
    return h;
  };
  const all = [],
    bins = new Bins(1.5);
  for (let i = 0; i < n; i++) {
    const b = i * STRIDE,
      F = SPECIES[D[b + H.sp]];
    const c = {
      i,
      o: b,
      x: D[b],
      y: D[b + 1],
      z: D[b + 2],
      ax: D[b + 3],
      ay: D[b + 4],
      az: D[b + 5],
      nx: D[b + H.nx],
      ny: D[b + H.ny],
      nz: D[b + H.nz],
      R: rmean(i),
      F,
      seed: D[b + H.seed],
      d: D[b + H.dist],
    };
    if (!c.nx && !c.ny && !c.nz) {
      c.nx = c.ax;
      c.ny = c.ay;
      c.nz = c.az;
    }
    c.work = c.d < o.far;
    c.held = c.work && isHeld(c, c.R * 0.35);
    if (c.work) st.n++;
    all.push(c);
    bins.add(c);
  }
  const dirOf = (b, k) => [
    D[b + 6] * COS[k] + D[b + 9] * SIN[k],
    D[b + 7] * COS[k] + D[b + 10] * SIN[k],
    D[b + 8] * COS[k] + D[b + 11] * SIN[k],
  ];
  const sampleGround = (c, k) => {
    const b = c.o,
      [dx, dy, dz] = dirOf(b, k),
      r = D[b + O_R + k];
    let gh = 0;
    D[b + O_G + k * NG] = 0;
    for (let j = 1; j < NG; j++) {
      const s = (r * j) / (NG - 1),
        px = c.x + dx * s,
        py = c.y + dy * s,
        pz = c.z + dz * s;
      for (let it = 0; it < 2; it++) {
        const dd = clamp(rock(px + c.ax * gh, py + c.ay * gh, pz + c.az * gh), -0.25, 0.25);
        gh -= dd;
        if (Math.abs(dd) < 0.01) break;
      }
      D[b + O_G + k * NG + j] = gh = clamp(gh, -0.2 - s * 0.9, 0.2 + s * 0.9);
    }
  };
  const setR = (c) => {
    c.R = rmean(c.i);
    D[c.o + H.R] = c.R;
  };
  const scaleR = (c, k, f) => {
    const b = c.o,
      r0 = D[b + O_R + k];
    if (r0 <= 0.05) return;
    D[b + O_R + k] = Math.max(0.05, r0 * f);
    const G0 = D.slice(b + O_G + k * NG, b + O_G + k * NG + NG);
    for (let j = 1; j < NG; j++) {
      const x = j * f,
        a = Math.min(NG - 2, x | 0);
      D[b + O_G + k * NG + j] = mix(G0[a], G0[a + 1], x - a);
    }
  };
  const upright = (c, tilt) => {
    let ax = c.nx * tilt,
      ay = c.ny * tilt + 1 - tilt,
      az = c.nz * tilt;
    const l = Math.hypot(ax, ay, az) || 1;
    ax /= l;
    ay /= l;
    az /= l;
    if (ax * c.ax + ay * c.ay + az * c.az > 0.985) return;
    const b = c.o,
      old = [];
    for (let k = 0; k < NS; k++) old.push([dirOf(b, k), D[b + O_L + k]]);
    const L = [0, 1, 2].map(
      (a) => D[b + 6 + a] * D[b + H.lx] + D[b + 3 + a] * D[b + H.ly] + D[b + 9 + a] * D[b + H.lz],
    );
    const fr = frameOf(ax, ay, az);
    D.set([ax, ay, az, ...fr], b + 3);
    c.ax = ax;
    c.ay = ay;
    c.az = az;
    D[b + H.lx] = L[0] * fr[0] + L[1] * fr[1] + L[2] * fr[2];
    D[b + H.ly] = L[0] * ax + L[1] * ay + L[2] * az;
    D[b + H.lz] = L[0] * fr[3] + L[1] * fr[4] + L[2] * fr[5];
    for (let k = 0; k < NS; k++) {
      const d = dirOf(b, k);
      let best = old[0],
        bd = -9;
      for (const q of old) {
        const s = q[0][0] * d[0] + q[0][1] * d[1] + q[0][2] * d[2];
        if (s > bd) {
          bd = s;
          best = q;
        }
      }
      D[b + O_L + k] = best[1];
    }
  };
  const drop = (c) => {
    c.gone = true;
    X[c.i * XW + PLAN.d] = GONE;
    st.gone++;
  };
  const seat = (c, R) => {
    let lo = 0,
      hi = 0,
      bad = 0;
    for (let k = 0; k < NS; k += 2) {
      const [dx, dy, dz] = dirOf(c.o, k);
      let gh = 0;
      for (let j = 1; j <= 3; j++) {
        const s = (R * j) / 3,
          px = c.x + dx * s,
          py = c.y + dy * s,
          pz = c.z + dz * s;
        for (let it = 0; it < 3; it++) gh -= clamp(rock(px + c.ax * gh, py + c.ay * gh, pz + c.az * gh), -0.3, 0.3);
        if (Math.abs(rock(px + c.ax * gh, py + c.ay * gh, pz + c.az * gh)) > 0.15 || Math.abs(gh) > 0.15 + s * 0.8) {
          bad++;
          break;
        }
      }
      if (bad > 2) return -1;
      lo = Math.min(lo, gh);
      hi = Math.max(hi, gh);
    }
    return (hi - lo) / R;
  };
  st.under = 0;
  if (env.clears)
    for (const c of all) {
      if (c.held) continue;
      const lf = D[c.o + H.lift],
        h = lf + Math.min(D[c.o + H.hmax], c.R * (c.F.h || 0.6));
      if (!env.clears(c.x, c.y - lf, c.z, c.R, h, c.ax, c.ay, c.az)) continue;
      const roof =
        env.clears.roof && !c.F.layer && c.F.form !== 'table'
          ? env.clears.roof(c.x, c.y, c.z, c.R) / Math.max(0.5, c.ay)
          : 0;
      if (roof > 0.15 && roof < 9) {
        c.roof = roof;
        D[c.o + H.hmax] = Math.min(D[c.o + H.hmax], roof);
        continue;
      }
      drop(c);
      st.under++;
    }
  const cleared = (c, r, h) =>
    (env.blocked && env.blocked(c.x, c.y, c.z, r, h)) || (env.clears && env.clears(c.x, c.y, c.z, r, h));
  st.lens = 0;
  if (env.view)
    for (const c of all) {
      if (
        c.gone ||
        !c.work ||
        c.held ||
        !((c.F.form === 'table' && c.R > 0.3) || (c.F.form === 'massive' && c.R > 0.55))
      )
        continue;
      if (env.view(c.x, c.y + 0.2, c.z, c.R, o.lens + c.R) - c.R * 0.5 >= o.lens * 0.6) continue;
      if (c.F.form === 'table') drop(c);
      else {
        const k = 0.45 / c.R;
        for (let s = 0; s < NS; s++) scaleR(c, s, k);
        setR(c);
        const x = c.i * XW;
        if (X[x] > 0) X[x] *= Math.max(0.7, k);
      }
      st.lens++;
    }
  const cells = new Map();
  for (const c of all) {
    if (
      !c.work ||
      c.gone ||
      c.held ||
      c.roof ||
      c.F.layer ||
      c.F.form === 'crust' ||
      c.R < 0.18 ||
      c.ny < (o.slope ?? 0.45)
    )
      continue;
    if (o.leadTo && env.view && env.view(c.x, c.y + 0.3, c.z, c.R, o.leadTo) >= o.leadTo) continue;
    const k = key2(Math.floor(c.x / o.cell), Math.floor(c.z / o.cell));
    let l = cells.get(k);
    if (!l) cells.set(k, (l = []));
    l.push(c);
  }
  const leaders = [],
    plates = [];
  for (const c of all) if (!c.gone && c.F.form === 'table') plates.push(c);
  const RULE = { corymb: 1, bush: 1, branch: 1, hispid: 1 };
  const roomAt = (c, r) =>
    Math.min(c.roof || 9, (env.room ? Math.min(3, env.room(c.x, c.y, c.z, r)) : 3) / Math.max(0.6, c.ay));
  const seenAt = (c) => Math.min(c.d, env.view ? env.view(c.x, c.y + 0.3, c.z, c.R, 60) : c.d);
  const LL = o.leadLens ?? o.lens,
    atLens = (c, r) => !!env.view && env.view(c.x, c.y + 0.3, c.z, r, LL + r) - r * 0.5 < LL;
  const hOf = (c) => {
    const h = X[c.i * XW];
    return h > 0 ? h : Math.min(D[c.o + H.hmax], c.R * (c.F.h || 0.6));
  };
  const mark = (c, id, clone, h, code, habit, wear) => {
    const b = c.o,
      x = c.i * XW;
    c.F = SPECIES[SP[id]];
    D[b + H.sp] = SP[id];
    D[b + H.clone] = clone;
    D[b + H.life] = clamp(c.R / c.F.rmax, 0.5, 0.95);
    if (X[x] < 0) X.set([Math.min(0.5, 0.15 + 0.3 * c.R), c.x, c.y + 0.15, c.z, c.R * 0.6, 0], x);
    X[x + PLAN.form] = -1;
    X[x + PLAN.habit] = habit;
    X[x + PLAN.wear] = wear;
    X[x + PLAN.fuse] = 0;
    X[x + PLAN.crown] = 0;
    X[x + PLAN.scale] = h;
    X[x + PLAN.a] = 20000 + leaders.length;
    X[x + PLAN.b] = 0;
    X[x + PLAN.d] = LEAD + code;
    c.lead = true;
  };
  const lead = (c, kind) => {
    c.kind = kind;
    leaders.push(c);
  };
  const part = (q, c, rr) => {
    const dd = dist3(c, q);
    let any = false;
    for (let s = 0; s < NS; s++) {
      const [dx, dy, dz] = dirOf(q.o, s),
        r = D[q.o + O_R + s],
        a = (c.x - q.x) * dx + (c.y - q.y) * dy + (c.z - q.z) * dz;
      if (a <= 0) continue;
      const off2 = Math.max(0, dd * dd - a * a);
      if (off2 > rr * rr) continue;
      const lim = Math.max(0.06, a - Math.sqrt(rr * rr - off2));
      if (lim < r) {
        scaleR(q, s, Math.max(0.55, lim / r));
        D[q.o + O_C + s] = 0;
        any = true;
      }
    }
    if (any) setR(q);
  };
  const shade = (c, h, den) =>
    bins.each(c.x, c.z, c.R + 1.2, (q) => {
      if (q === c || q.gone || q.F.layer || dist3(c, q) > c.R + q.R + 0.6) return;
      const e = q.o + O_O;
      D.copyWithin(e + 5, e, e + (OCC - 1) * 5);
      D.set([c.x + c.ax * h * 0.4, c.y + c.ay * h * 0.4, c.z + c.az * h * 0.4, c.R * 0.85, den], e);
    });
  const holdUnder = (q, lim) => {
    const h = hOf(q);
    if (h <= lim) return true;
    if (lim < 0.1 || lim < h * 0.45) return false;
    const x = q.i * XW;
    if (q.lead) {
      X[x + PLAN.scale] = Math.min(X[x + PLAN.scale], lim);
      D[q.o + H.hmax] = Math.min(D[q.o + H.hmax], lim);
      return true;
    }
    if (q.F.form === 'massive') {
      mark(q, q.F.id, D[q.o + H.clone], lim, 0, X[x + PLAN.habit], X[x + PLAN.wear]);
      q.soft = true;
    }
    D[q.o + H.hmax] = Math.min(D[q.o + H.hmax], lim);
    return true;
  };
  const THICKETS = ['staghorn'];
  const thicket = (c, rng) => {
    const TR = rng.range(o.thicket[0], o.thicket[1]);
    if (atLens(c, TR)) return false;
    if (isHeld(c, TR * 0.5, true)) return false;
    if (cleared(c, 0.6, 0.5)) return false;
    if (env.canyon && env.canyon(c.x, c.y + 0.4, c.z) < 0.6) return false;
    const free = roomAt(c, TR * 0.6);
    if (free < 0.4) return false;
    const mem = [c];
    let area = c.R * c.R;
    const near = [];
    bins.each(c.x, c.z, TR + 1.5, (q) => {
      if (q !== c && !q.gone) near.push([dist3(c, q), q]);
    });
    near.sort((a, b) => a[0] - b[0] || a[1].i - b[1].i);
    for (const [d, q] of near) {
      if (d > TR) break;
      if ((q.lead || q.F.form === 'table') && d < TR * 0.8) return false;
      if (q.lead || q.held || q.roof || !q.work || !RULE[q.F.form] || q.R < 0.14 || q.ny < 0.15 || mem.length >= 8)
        continue;
      mem.push(q);
      area += q.R * q.R;
    }
    if (mem.length < 2 || area < 0.25) return false;
    const id = THICKETS[st.stag % THICKETS.length],
      clone = 400000 + leaders.length,
      habit = id === 'corymbose' ? rng.range(0, 0.7) : rng.next();
    const H0 = Math.min(
      free,
      id === 'staghorn' ? rng.range(0.5, 0.7) : id === 'corymbose' ? rng.range(0.36, 0.46) : rng.range(0.45, 0.6),
    );
    const d = seenAt(c),
      f = SPECIES[SP[id]].form,
      antler = f === 'branch' || f === 'hispid' || f === 'bush';
    const lod = antler
      ? d < o.mid + 4
        ? 9.7
        : clamp(d * 0.9, 10, 20)
      : f === 'column'
        ? clamp(d, 10, 20)
        : clamp(d * 1.15, 9, 19);
    const code = !antler ? 0 : id === 'staghorn' ? ARBOR : d < o.mid ? MID : f === 'bush' ? 0 : FULL;
    for (const q of mem) {
      if (q !== c && atLens(q, q.R)) continue;
      const t = sat(dist3(c, q) / TR),
        h = Math.min(roomAt(q, q.R * 0.6), H0 * mix(1, 0.65, t) * rng.range(0.8, 1.2));
      if (h < 0.25) continue;
      for (let s = 0; s < NS; s++) {
        const r = D[q.o + O_R + s];
        D[q.o + O_R + s] = Math.min(Math.max(r, 0.7), r * 1.15 + 0.04);
        for (let j = 1; j < NG; j++) D[q.o + O_G + s * NG + j] *= 1.08;
        D[q.o + O_C + s] = 0.01;
      }
      setR(q);
      mark(q, id, clone, h, code, habit, 0.2);
      D[q.o + H.hmax] = h;
      D[q.o + H.dist] = lod;
      X[q.i * XW + PLAN.fuse] = 1;
    }
    if (!c.lead) return false;
    if (o.ring > 0)
      for (const [, q] of near) {
        if (q.lead || q.held || q.F.layer || !RULE[q.F.form]) continue;
        let edge = 9;
        for (const m of mem) if (m.lead) edge = Math.min(edge, dist3(m, q) - m.R);
        if (edge < o.ring * 0.5 + q.R * 0.4 && q.R < 0.6 && d > 10) {
          drop(q);
          continue;
        }
        if (edge < o.ring + q.R) for (const m of mem) if (m.lead) part(q, m, m.R + o.ring * 0.8);
      }
    lead(c, 'thicket');
    st.stag++;
    st.members += mem.length;
    return true;
  };
  const undo = [];
  const head = (c, rng, want, rose = false) => {
    let was = null;
    if (o.headMax && !rose && c.R > o.headMax * 0.85 && c.ny < 0.5) {
      was = [];
      bins.each(c.x, c.z, c.R + 4, (q) =>
        was.push([q, { ...q }, D.slice(q.o, q.o + STRIDE), X.slice(q.i * XW, q.i * XW + XW)]),
      );
    }
    const g0 = st.gone,
      ok = head1(c, rng, want, rose);
    if (ok && was && c.R > o.headMax) {
      const hit = was.filter(
        ([q, , d, x]) => d.some((v, k) => v !== D[q.o + k]) || x.some((v, k) => v !== X[q.i * XW + k]),
      );
      st.heads--;
      st.gone = g0;
      undo.push(() => {
        for (const [q, s, d, x] of hit) {
          if (q !== c && q.lead) continue;
          Object.assign(q, s);
          q.lead = s.lead;
          D.set(d, q.o);
          X.set(x, q.i * XW);
        }
        leaders.splice(leaders.indexOf(c), 1);
      });
    }
    return ok;
  };
  const head1 = (c, rng, want, rose = false) => {
    if (isHeld(c, want * 0.5, true)) return false;
    if (cleared(c, want * 0.6, want * 0.5)) return false;
    if (env.canyon && env.canyon(c.x, c.y + 0.4, c.z) < want * 0.5) return false;
    if (atLens(c, want)) return false;
    if (atLens(c, want + 1)) want = Math.min(want, o.big[0] + 0.05);
    let R = Math.max(c.R, want),
      sp = seat(c, R);
    for (const f of [0.85, 0.72, 0.6]) {
      if (sp >= 0 && sp <= 1.5) break;
      if (want * f < 0.42) break;
      R = Math.max(c.R, want * f);
      sp = seat(c, R);
    }
    if (sp < 0 || sp > 1.8) return false;
    const free = roomAt(c, R * 0.7);
    if (free < 0.28) return false;
    let blocked = false;
    bins.each(c.x, c.z, R + 1.8, (q) => {
      if (q === c || q.gone || blocked) return;
      if (q.F.form === 'table')
        blocked = Math.hypot(q.x - c.x, q.z - c.z) < R * 0.7 + q.R * 0.8 && Math.abs(q.y - c.y) < 1;
      else if (q.lead) blocked = dist3(q, c) < R * 0.7 + q.R * 0.4;
      else if (q.held) blocked = dist3(q, c) < R * 0.5 + q.R * 0.3;
    });
    if (blocked) return false;
    upright(c, 0.55);
    const b = c.o,
      ph = rng.range(0, 50),
      ea = rng.range(0, TAU);
    for (let s = 0; s < NS; s++) {
      D[b + O_R + s] =
        R * (1 + 0.12 * Math.cos(2 * ((s / NS) * TAU - ea)) + 0.14 * noise(COS[s] * 1.3 + ph, SIN[s] * 1.3, 4));
      D[b + O_C + s] = 0;
      sampleGround(c, s);
    }
    setR(c);
    let h;
    if (rose) {
      h = Math.min(free, c.R * 0.6);
      mark(c, 'turbinaria', 0, h, 0, rng.next(), 0.2);
      D[b + H.hmax] = h;
      D[b + H.life] = 1;
      D[b + H.dist] = clamp(seenAt(c) * 0.9, 7, 18);
      lead(c, 'rose');
      st.roses++;
    } else {
      const hero = HERO[st.heads % HERO.length];
      h = Math.min(free, c.R * rng.range(0.8, 0.95));
      mark(c, HEADS[hero][0], 420000 + leaders.length, h, hero + 1, rng.next(), rng.range(0.1, 0.35));
      D[b + H.hmax] = Math.max(0.3, free);
      D[b + H.dist] = clamp(seenAt(c) * 0.8, 6, 14);
      lead(c, 'head');
      st.heads++;
    }
    const taken = [],
      tight = o.ring <= 0;
    bins.each(c.x, c.z, R + 2, (q) => {
      if (q === c || q.gone || q.F.layer || q.lead) return;
      const dd = dist3(c, q);
      if (dd < R + (tight ? -0.1 : o.ring * 0.4) + q.R * 0.3 && !q.held && (q.R < 0.6 || dd < R)) {
        drop(q);
        taken.push(q);
        return;
      }
      if (dd <= R + o.ring + q.R * 1.2) part(q, c, R + (tight ? 0 : o.ring * 0.5));
    });
    shade(c, h, 1);
    const occ = [];
    for (let s = 0; s < OCC; s++) {
      const e = b + O_O + s * 5;
      if (D[e + 3] > 0 && !taken.some((q) => Math.hypot(D[e] - q.x, D[e + 1] - q.y, D[e + 2] - q.z) < q.R + 0.1))
        occ.push(...D.subarray(e, e + 5));
    }
    D.fill(0, b + O_O, b + STRIDE);
    D.set(occ, b + O_O);
    return true;
  };
  const plate = (c, rng, R, mate) => {
    const { x, y, z } = c;
    if (D[c.o + H.hmax] < 0.2) return false;
    if (c.ny < 0.3 || isHeld(c, R * 0.6, true) || cleared(c, R * 0.7, 0.6)) return false;
    const sw = env.show ? env.show(x, y + 0.4, z) : NONE;
    if (atLens(c, R) || (!mate && sw.d < 14 && sw.low < o.below)) return false;
    if (env.canyon && env.canyon(x, y + 0.4, z) < R + 0.2) return false;
    if (
      plates.some((q) => q !== mate && !q.gone && Math.hypot(q.x - x, q.z - z) < q.R + R + 1.2 && Math.abs(q.y - y) < 2)
    )
      return false;
    let under = 0.15,
      blocked = false;
    const near = [];
    bins.each(x, z, R + 1.5, (q) => {
      if (q === c || q === mate || q.gone || blocked) return;
      const d = Math.hypot(q.x - x, q.z - z);
      if (d > R + q.R * 0.6 || Math.abs(q.y - y) > 1.2) return;
      if (q.F.layer) {
        if (d < R + q.R) blocked = true;
        return;
      }
      near.push([q, d]);
      const top = q.y + hOf(q) * Math.max(0.3, q.ay) - y;
      if (d < R * 0.8) {
        if ((q.lead || (q.held && d < R * 0.5)) && top > 0.3) blocked = true;
        if (q.F.form === 'massive' && q.R > 0.5 && d < R * 0.6) blocked = true;
        under = Math.max(under, Math.min(top, 0.35));
      }
    });
    if (blocked) return false;
    const lift = clamp(Math.max(R * rng.range(0.38, 0.55), under + 0.05), 0.25, 0.52) * (mate ? 0.8 : 1),
      py = y + lift;
    if (rock(x, py + 0.3, z) < 0.22) return false;
    const room = env.room ? env.room(x, y, z, R * 0.8) : 3;
    if (room < lift + 0.3) return false;
    let air = 0;
    for (let k = 0; k < NS; k += 2) if (rock(x + COS[k] * 0.22, y - 0.25, z + SIN[k] * 0.22) > 0.1) air++;
    if (air > 3) return false;
    const rr = new Float32Array(NS),
      fa = rng.range(0, TAU),
      ph = rng.range(0, 50),
      ol = Math.hypot(c.nx, c.nz) || 1;
    for (let k = 0; k < NS; k++) {
      const want =
        R *
        clamp(
          1 +
            0.15 * Math.cos((k / NS) * TAU - fa) +
            0.15 * noise(COS[k] * 1.4 + ph, SIN[k] * 1.4, 2) +
            0.25 * ((COS[k] * c.nx + SIN[k] * c.nz) / ol) * Math.min(1, ol * 2),
          0.7,
          1.3,
        );
      let s = 0.1;
      for (; s < want; s += 0.08) {
        const qx = x + COS[k] * s,
          qz = z + SIN[k] * s,
          dd = rock(qx, py + 0.03, qz);
        if (dd < 0.07 || (s > 0.5 && dd > 0.7 + s * 0.7)) break;
        if (mate && Math.abs(mate.y - py) < 0.14 && Math.hypot(qx - mate.x, qz - mate.z) < mate.R) break;
      }
      rr[k] = Math.min(s, want);
    }
    for (let it = 0; it < 2 * NS; it++) {
      const k = it % NS,
        j = (k + 1) % NS,
        j2 = (NS - k) % NS;
      rr[j] = Math.min(rr[j], rr[k] * 1.3 + 0.03);
      rr[j2] = Math.min(rr[j2], rr[k] * 1.3 + 0.03);
    }
    let a2 = 0,
      mn = 9;
    for (let k = 0; k < NS; k++) {
      a2 += rr[k] * rr[k];
      mn = Math.min(mn, rr[k]);
    }
    const Rm = Math.sqrt(a2 / NS);
    if (Rm < Math.max(0.38, R * 0.6) || mn < R * 0.25) return false;
    const b = c.o,
      d = seenAt(c);
    D.set([x, py, z, 0, 1, 0, 1, 0, 0, 0, 0, 1], b);
    c.y = py;
    c.ax = 0;
    c.ay = 1;
    c.az = 0;
    D[b + H.lift] = lift;
    D[b + H.hmax] = Math.min(9, room);
    D[b + H.lx] = 0;
    D[b + H.ly] = 1;
    D[b + H.lz] = 0;
    D[b + H.vigor] = 1;
    D[b + H.fx] = 0;
    D[b + 31] = 0;
    for (let k = 0; k < NS; k++) {
      D[b + O_R + k] = rr[k];
      D[b + O_C + k] = 0;
      const qx = x + COS[k] * (rr[k] + 0.15),
        qz = z + SIN[k] * (rr[k] + 0.15);
      D[b + O_L + k] = sat(0.5 * sat(rock(qx, py + 0.05, qz) / 0.25) + 0.5 * sat(rock(qx, py + 0.45, qz) / 0.45));
      let gh = -lift;
      for (let j = 0; j < NG; j++) {
        const s = (rr[k] * j) / (NG - 1);
        if (s < 0.7) {
          let h = 0;
          for (let it = 0; it < 10; it++) {
            const dd = rock(x + COS[k] * s, py + h, z + SIN[k] * s);
            if (dd < 0.01 || h < -0.8) break;
            h -= Math.max(dd, 0.04);
          }
          gh = Math.max(h, -0.8);
        }
        D[b + O_G + k * NG + j] = gh;
      }
    }
    D.fill(0, b + O_O, b + STRIDE);
    setR(c);
    mark(c, 'table', mate ? D[mate.o + H.clone] : 450000 + leaders.length, 0.12, 0, 0.5, 0.2);
    D[b + H.dist] = clamp(d * 1.05, 9, 20);
    for (const [q, dd] of near) {
      if (q.y > py) continue;
      if (dd < Rm) {
        if (dd < 0.25 + q.R * 0.4 && !q.held && !q.lead) {
          drop(q);
          continue;
        }
        if (!holdUnder(q, (py - q.y - 0.08) / Math.max(0.5, q.ay)) && !q.held && !q.lead) {
          drop(q);
          continue;
        }
      }
      const e = q.o + O_O;
      D.copyWithin(e + 5, e, e + (OCC - 1) * 5);
      D.set([x, py, z, Rm * 0.8, TABLE], e);
    }
    plates.push(c);
    st.plates++;
    if (!mate) lead(c, 'plate');
    return true;
  };
  const table = (c, rng) => {
    const R = rng.range(o.plate[0], o.plate[1]),
      y0 = c.y;
    if (!plate(c, rng, R, null)) return false;
    if (rng.chance(0.5)) {
      const mates = [];
      bins.each(c.x, c.z, c.R + 0.8, (m) => {
        const d = Math.hypot(m.x - c.x, m.z - c.z);
        if (
          !m.gone &&
          !m.lead &&
          !m.held &&
          m.work &&
          !m.F.layer &&
          m.F.form !== 'crust' &&
          d > c.R * 0.9 &&
          d < c.R + 0.6 &&
          Math.abs(m.y - y0) < 0.7
        )
          mates.push(m);
      });
      mates.sort((a, b) => a.y - b.y || a.i - b.i);
      let got = 0;
      const most = rng.int(1, 2);
      for (const m of mates.slice(0, 6))
        if (!m.lead && plate(m, rng, c.R * rng.range(0.6, 0.85), c) && ++got >= most) break;
    }
    return true;
  };
  const KINDS = [
    ['head', o.mix.head],
    ['plate', o.mix.plate],
    ['thicket', o.mix.thicket],
    ['rose', o.mix.rose],
  ];
  const build = {
    head: (c, r, w) => head(c, r, w),
    rose: (c, r, w) => head(c, r, Math.min(0.85, w * 0.85), true),
    plate: (c, r) => table(c, r),
    thicket: (c, r) => RULE[c.F.form] && thicket(c, r),
  };
  const NONE = { w: 0, up: 0, low: 9, d: 99 };
  const stations = env.stations || [];
  if (stations.length) {
    const isKept = (c) => {
      let h = false;
      heldB.each(c.x, c.z, 3, (q) => {
        if (q.kept && (q.y === q.y ? dist3(c, q) : Math.hypot(c.x - q.x, c.z - q.z)) < q.r) h = true;
      });
      return h;
    };
    st.station = dressStations(stations, D, X, {
      all,
      drop,
      mark,
      sampleGround,
      setR,
      shade,
      isKept,
      ground: (x, z) => T.surfaceAt(x, z).y,
      room: (x, y, z, r) => (env.room ? Math.min(3, env.room(x, y, z, r)) : 3),
      add: (c) => bins.add(c),
    });
  }
  const pull = (l) => {
    let w = 0;
    if (o.leadTo && env.show)
      for (let q = 0; q < l.length; q += Math.max(1, l.length >> 2))
        w = Math.max(w, env.show(l[q].x, l[q].y, l[q].z).w);
    return w;
  };
  for (const [, k, l] of [...cells].map(([k, l]) => [pull(l), k, l]).sort((a, b) => b[0] - a[0] || a[1] - b[1])) {
    const rng = new Rng(hash(k, 71, 9));
    if (!rng.chance(o.lead) || leaders.length >= (o.leadMax ?? 1e9)) continue;
    for (const c of l) {
      c.show = env.show ? env.show(c.x, c.y, c.z) : NONE;
      c.rank = Math.min(c.R, 0.6) * (1 + o.seen * c.show.w) * mix(0.8, 1.2, u01(c.seed, 11));
    }
    l.sort((a, b) => b.rank - a.rank || a.i - b.i);
    const turns = (l.length > 14 || l[0].show.w > 0.4) && rng.chance(o.second + l[0].show.w) ? 2 : 1;
    for (let t = 0; t < turns; t++) {
      const at = l[0],
        want = rng.range(o.big[0], o.big[1]) * mix(1, 1.1, at.show.w);
      const order = KINDS.map(([kind, w], n) => {
        let s = w * mix(0.5, 1.5, u01(k, 20 + n, t));
        if (kind === 'head' && env.view) s *= mix(1, 0.75, sstep(14, 24, env.view(at.x, at.y, at.z, 1, 30)));
        if (kind === 'plate' && at.show.w > 0) s *= mix(0.4, 1.3, sstep(-0.5, 1.5, at.show.up));
        for (const q of leaders) if (q.kind === kind) s *= mix(0.15, 1, sstep(2, 7, dist3(q, at)));
        return [s, kind];
      })
        .filter((e) => e[0] > 0)
        .sort((a, b) => b[0] - a[0]);
      let done = false;
      for (const [, kind] of order.slice(0, at.show.w > 0.3 ? 4 : 3)) {
        let tries = 0;
        for (const c of l) {
          if (tries >= (at.show.w > 0.3 ? 10 : 6)) break;
          if (c.gone || c.lead || leaders.some((q) => dist3(q, c) < o.apart)) continue;
          if (stations.length && (c.station || holds(stations, c.x, c.y, c.z))) continue;
          tries++;
          if (build[kind](c, rng, want)) {
            done = true;
            break;
          }
        }
        if (done) break;
      }
    }
  }
  const cand = [],
    q = 1 / o.scale;
  for (const c of all) {
    if (!c.work || c.gone || c.lead || c.held) continue;
    const f = c.F.form;
    if (f === 'table') {
      if (u01(c.seed, 3) > (c.R < o.tableR ? o.tables : mix(o.tables, 1, 0.5))) {
        drop(c);
        st.tables++;
      }
      continue;
    }
    if (f === 'shelf' && u01(c.seed, 5) > o.tables) {
      drop(c);
      st.tables++;
      continue;
    }
    if (c.F.layer) continue;
    if (o.open <= 0) {
      cand.push(c);
      continue;
    }
    const fld = fbm(c.x * q + 5.3, c.y * q * 1.3, c.z * q, 2) * 2.6;
    const low = 1 - sstep(0.2, 1.5, c.y - sandH(c.x, c.z));
    c.hold =
      fld +
      (env.show ? 0.8 * env.show(c.x, c.y, c.z).w : 0) +
      (env.view ? 0.8 * (1 - sstep(12, 18, env.view(c.x, c.y, c.z, 0.5, 18))) : 0) -
      o.low * low +
      1.0 * sstep(0.35, 0.8, c.R) +
      (f === 'massive' || f === 'whorl' ? 0.5 : 0) +
      (u01(c.seed, 1) - 0.5) * 0.3;
    cand.push(c);
  }
  const sorted = cand.map((c) => c.hold).sort((a, b) => a - b),
    cut = sorted.length && o.open > 0 ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * o.open))] : -1e9;
  const W = { massive: 1, corymb: 0.8, bush: 0.8, whorl: 0.8, hispid: 0.6, column: 0.7, branch: 0.4 };
  for (const c of cand) {
    const f = c.F.form;
    if (c.roof) continue;
    if (
      c.hold < cut ||
      ((f === 'corymb' || f === 'bush') &&
        c.R < 0.4 &&
        u01(c.seed, 2) < o.thin &&
        !(env.view && env.view(c.x, c.y, c.z, 0.5, 12) < 12))
    )
      drop(c);
  }
  st.turned = 0;
  if (o.even > 0) {
    const TO = [
      ['platygyra', 3],
      ['turbinaria', 1.3],
      ['favites', 1.6],
      ['lobophyllia', 1.2],
      ['dipsastraea', 1.4],
      ['columnar', 1.0],
    ];
    const grpOf = (f) => (f === 'massive' ? 0 : f === 'whorl' ? 1 : f === 'column' ? 2 : 3);
    for (const c of cand
      .filter((c) => !c.gone && RULE[c.F.form] && c.R > 0.25 && c.ny > 0.4)
      .sort((a, b) => b.R - a.R || a.i - b.i)) {
      const A = [0, 0, 0, 0];
      let same = 0,
        tot = 0;
      bins.each(c.x, c.z, 2.2, (m) => {
        if (m.gone || m.F.layer || m.F.form === 'crust' || dist3(c, m) > 2.2) return;
        const a = m.R * m.R;
        A[grpOf(m.F.form)] += a;
        tot += a;
        if (m.F.form === c.F.form) same += a;
      });
      const p = o.even * sstep(0.45, 0.85, A[3] / tot) * mix(0.6, 1.3, sstep(0.3, 0.7, same / tot));
      if (u01(c.seed, 31) > p) continue;
      const rng = new Rng(hash(c.seed, 32, 7));
      const w = TO.map(([id]) => {
        const g = grpOf(SPECIES[SP[id]].form);
        return (
          (g === 2 && c.ny < 0.7
            ? 0
            : g === 0 && env.view
              ? mix(1, 0.65, sstep(13, 22, env.view(c.x, c.y, c.z, 0.5, 30)))
              : 1) /
          (0.15 + (A[g] / tot) * (g === 0 ? 1 : 2.5))
        );
      });
      let sum = 0;
      TO.forEach((e, i) => {
        sum += w[i] *= e[1];
      });
      let r = rng.next() * sum,
        i = 0;
      while (i < TO.length - 1 && (r -= w[i]) > 0) i++;
      const id = TO[i][0],
        F = SPECIES[SP[id]],
        free = roomAt(c, c.R * 0.6);
      if (free < 0.2) continue;
      const cap = atLens(c, c.R) ? 0.35 : F.form === 'massive' ? 0.7 : 0.65;
      if (c.R > cap) {
        const k = cap / c.R;
        for (let s = 0; s < NS; s++) scaleR(c, s, k);
        setR(c);
      }
      for (let s = 0; s < NS; s++) D[c.o + O_C + s] = 0;
      const h = Math.min(free, c.R * (F.form === 'massive' ? rng.range(0.7, 0.9) : F.form === 'whorl' ? 0.65 : 0.95));
      mark(c, id, 0, h, 0, rng.next(), rng.range(0.1, 0.4));
      c.soft = true;
      D[c.o + H.hmax] = F.form === 'massive' ? Math.max(h, Math.min(free, 1)) : h;
      if (F.form === 'column') D[c.o + H.dist] = Math.max(D[c.o + H.dist], 9.8);
      if (F.form === 'whorl') D[c.o + H.dist] = Math.max(D[c.o + H.dist], 6);
      c.d = D[c.o + H.dist];
      st.turned++;
    }
  }
  if (o.fuller > 0)
    for (const c of cand) {
      if (c.gone || c.lead || c.F.form !== 'massive' || c.R < 0.2) continue;
      const x = c.i * XW,
        h0 = X[x];
      if (!(h0 > 0)) continue;
      const sv = env.show && o.swell > 1 ? env.show(c.x, c.y, c.z) : NONE,
        k = o.swell <= 1 || atLens(c, c.R) ? 1 : Math.min(1 + 0.4 * sv.w, Math.max(1, 0.75 / c.R));
      if (k > 1.08 && c.ny > 0.4 && !cleared(c, c.R * k * 0.6, c.R * 0.5)) {
        bins.each(c.x, c.z, c.R * k + 1, (m) => {
          if (m !== c && !m.gone && !m.held && !m.lead && RULE[m.F.form] && dist3(c, m) < c.R * k) drop(m);
        });
        for (let s = 0; s < NS; s++) {
          D[c.o + O_R + s] *= k;
          D[c.o + O_C + s] = 0;
          sampleGround(c, s);
        }
        setR(c);
      }
      const h = Math.min(roomAt(c, c.R * 0.6), Math.max(h0, c.R * o.fuller * mix(0.85, 1.15, u01(c.seed, 41))));
      if (h > h0 * 1.05) {
        mark(c, c.F.id, D[c.o + H.clone], h, 0, X[x + PLAN.habit], X[x + PLAN.wear]);
        c.soft = true;
        D[c.o + H.hmax] = Math.max(D[c.o + H.hmax], h);
      }
    }
  st.swelled = 0;
  if (o.swell > 1)
    for (const c of cand
      .filter((c) => !c.gone && !c.lead && c.R > 0.3 && c.F.form !== 'crust' && c.ny > 0.4)
      .sort((a, b) => b.R - a.R || a.i - b.i)) {
      if (c.gone || c.roof || u01(c.seed, 7) > 0.5 || atLens(c, c.R)) continue;
      const k = Math.min(o.swell, Math.max(1, 0.8 / c.R));
      if (k < 1.05) continue;
      const R2 = c.R * k;
      bins.each(c.x, c.z, R2 + 1, (q) => {
        if (
          q !== c &&
          !q.gone &&
          !q.held &&
          !q.lead &&
          RULE[q.F.form] &&
          q.R < c.R * 0.7 &&
          dist3(c, q) < R2 * 0.8 + q.R * 0.3
        )
          drop(q);
      });
      for (let s = 0; s < NS; s++) {
        D[c.o + O_R + s] *= k;
        D[c.o + O_C + s] = 0;
        sampleGround(c, s);
      }
      setR(c);
      const x = c.i * XW;
      if (X[x] > 0) X[x] = Math.min(X[x] * k, Math.max(X[x], roomAt(c, c.R * 0.6)));
      D[c.o + H.hmax] = Math.max(D[c.o + H.hmax], Math.min(D[c.o + H.hmax] * k, roomAt(c, c.R * 0.6)));
      st.swelled++;
    }
  for (const c of cand) {
    const f = c.F.form;
    if (c.gone) continue;
    const w = sat(o.gap) * (W[f] || 0);
    const cl = D[c.o + H.clone];
    if (cl && RULE[f] && w >= 0.1 && c.R >= 0.12) {
      let kin = 0,
        other = 0;
      bins.each(c.x, c.z, c.R + 0.8, (q) => {
        if (q === c || q.gone || dist3(c, q) > c.R + q.R + 0.05) return;
        if (D[q.o + H.clone] === cl && RULE[q.F.form]) kin++;
        else other++;
      });
      if (kin && !other) {
        X[c.i * XW + PLAN.fuse] = Math.max(X[c.i * XW + PLAN.fuse], 0.8);
        continue;
      }
    }
    if (w < 0.1 || c.R < 0.12) continue;
    const gap = clamp(c.R * 0.3, 0.05, 0.16) * w;
    let any = false;
    for (let k = 0; k < NS; k++) {
      if (!D[c.o + O_C + k]) continue;
      const r = D[c.o + O_R + k];
      scaleR(c, k, Math.max(0.75, (r - gap) / Math.max(r, 0.05)));
      D[c.o + O_C + k] = 0;
      any = true;
    }
    if (any) {
      setR(c);
      st.apart++;
    }
    if (f !== 'branch') X[c.i * XW + PLAN.fuse] *= 1 - w;
  }
  const view = env.view || (() => 99),
    byId = new Map(),
    ids = [],
    order = [];
  for (const c of all) {
    if (!c.work || c.gone || (c.lead && !c.soft)) continue;
    c.seen = view(c.x, c.y + 0.2, c.z, c.R + 0.5, 26);
    byId.set(c.i, c);
    if (c.F.form === 'massive') {
      ids.push(c.i);
      if (c.soft) X[c.i * XW + PLAN.d] = 0;
    }
    if (c.seen < o.near && c.R > 0.1) order.push(c);
  }
  st.varied = varyHeads(D, ids, X, (i) => byId.get(i).seen);
  for (const i of ids) if (byId.get(i).soft) X[i * XW + PLAN.d] += LEAD;
  const wOf = (c) =>
    ((c.R * c.R + 0.03) / Math.max(3, c.seen) ** 2) *
    (c.F.form === 'whorl' || c.F.form === 'massive' || MIDC[c.F.form] ? 1.5 : 1);
  order.sort((a, b) => wOf(b) - wOf(a) || a.i - b.i);
  let spent = 0;
  st.mid = 0;
  st.finer = 0;
  for (const c of order) {
    const f = c.F.form,
      d = c.seen,
      d0 = c.d,
      opts = [];
    if (MIDC[f] || f === 'column') {
      if (d0 < 9.5) continue;
      if (MIDC[f] && d < o.mid) opts.push([9.7, true]);
      if (d0 > 16.7) opts.push([15.5, false]);
    } else {
      let to = Math.max(
        f === 'corymb' ? 7.5 : f === 'whorl' ? 5 : f === 'table' ? 8 : 5.5,
        d * (f === 'corymb' ? 1.15 : f === 'whorl' ? 0.8 : 0.95),
      );
      if (f === 'shelf') to = Math.max(to, d0 < 7.5 ? 5 : 7.6);
      if (to < d0 * 0.92) {
        opts.push([to, false]);
        opts.push([Math.max(to, mix(to, d0, 0.5)), false]);
      }
    }
    const base = cost(f, c.R, d0);
    for (const [to, mid] of opts) {
      const p = Math.max(0, cost(f, c.R, to, mid) - base);
      if (spent + p > o.nearTris || p > 6e4) continue;
      spent += p;
      D[c.o + H.dist] = to;
      st.finer++;
      if (mid) {
        X[c.i * XW + PLAN.d] = MID;
        st.mid++;
      }
      break;
    }
  }
  st.nearK = Math.round(spent / 1e3);
  st.eased = 0;
  const was = new Map();
  Object.defineProperty(st, 'was', { value: was });
  if (o.thrift > 1)
    for (const c of all) {
      if (!c.work || c.gone || c.lead || c.station) continue;
      const f = c.F.form,
        d0 = D[c.o + H.dist],
        sv = c.seen < 26 ? c.seen : view(c.x, c.y + 0.2, c.z, c.R + 0.5, 40);
      if (f === 'table' || f === 'shelf') continue;
      if (X[c.i * XW + PLAN.d] === MID) continue;
      const cush = f === 'corymb' || f === 'whorl';
      let d1 = Math.max(d0, Math.min(sv, 40) * mix(cush ? 0.9 : 1, o.thrift, sstep(cush ? 10 : 7, cush ? 22 : 16, sv)));
      if (MIDC[f]) {
        if (d0 < 9.5) {
          if (sv < o.fine) continue;
          d1 = Math.max(d1, 9.7);
          if (sv < o.mid + 2 && !X[c.i * XW + PLAN.d]) {
            d1 = 9.7;
            X[c.i * XW + PLAN.d] = MID;
            st.mid++;
          }
        }
        if (d0 < 12 && d1 >= 12 && sv < 16) d1 = 11.9;
        if (d0 < 16 && d1 >= 16 && sv < 18) d1 = 15.8;
      } else if (f === 'corymb' && d0 < 20 && d1 >= 20 && sv < 24) d1 = 19.8;
      d1 = Math.min(d1, Math.max(d0, 38));
      if (d1 > d0) {
        was.set(c.i, d0);
        D[c.o + H.dist] = d1;
        st.eased++;
      }
    }
  let held = leaders.map((c) => [c.x, c.y - D[c.o + H.lift], c.z, c.kind === 'thicket' ? o.thicket[0] : c.R + o.ring]);
  Object.defineProperty(st, 'holds', {
    configurable: true,
    value: (x, y, z, r) => held.some((q) => Math.hypot(q[0] - x, (q[1] - y) * 0.7, q[2] - z) < q[3] + r),
  });
  Object.defineProperty(st, 'spare', {
    configurable: true,
    value: () => {
      if (!undo.length) return;
      for (const f of undo) f();
      undo.length = 0;
      held = leaders.map((c) => [c.x, c.y - D[c.o + H.lift], c.z, c.kind === 'thicket' ? o.thicket[0] : c.R + o.ring]);
    },
  });
  st.ms = Math.round(performance.now() - t0);
  return st;
}

export function clearPaths(jobs, res, film, bodies, want, k = { cam: 0.8, drop: 0.6, over: 0.5 }) {
  const CELL = 3,
    bins = new Map();
  const put = (p, reach) => {
    for (let i = Math.floor((p[0] - reach) / CELL); i <= Math.floor((p[0] + reach) / CELL); i++)
      for (let j = Math.floor((p[2] - reach) / CELL); j <= Math.floor((p[2] + reach) / CELL); j++) {
        const q = key2(i, j);
        let l = bins.get(q);
        if (!l) bins.set(q, (l = []));
        l.push(p);
      }
  };
  const n = Math.max(60, Math.round(film.DURATION * 4));
  for (let i = 0; i < n; i++) {
    const t = ((i + 0.5) / n) * film.DURATION,
      p = film.cameraAt(t).position;
    put([p[0], p[1], p[2], -1], k.cam);
    let B = [];
    try {
      B = (bodies && bodies(t)) || [];
    } catch {
      B = [];
    }
    for (const b of B)
      if (b && b.pos) {
        const r = (b.span || 3.6) * (k.span || 0.425);
        put([b.pos[0], b.pos[1], b.pos[2], r], r);
      }
  }
  const hits = (x, y, z, pad = 0) => {
    const l = bins.get(key2(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!l) return false;
    for (let i = 0; i < l.length; i++) {
      const p = l[i],
        dx = x - p[0],
        dy = y - p[1],
        dz = z - p[2];
      if (p[3] < 0) {
        const r = k.cam + pad;
        if (dx * dx + dy * dy + dz * dz < r * r) return true;
      } else if (dy > -k.drop - pad && dy < k.over + pad && dx * dx + dz * dz < (p[3] + pad) ** 2) return true;
    }
    return false;
  };
  const near = (x, y, z, r) => {
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
        const l = bins.get(key2(i, j));
        if (!l) continue;
        for (const p of l) {
          const e = r + (p[3] < 0 ? k.cam : p[3] + k.drop);
          if ((x - p[0]) ** 2 + (y - p[1]) ** 2 + (z - p[2]) ** 2 < e * e) return true;
        }
      }
    return false;
  };
  let removed = 0;
  res.forEach((r, q) => {
    const L = jobs[q].list;
    if (!r.i.length) return;
    if (jobs[q].added) {
      const b = jobs[q].giant;
      if (
        !near(
          (b[0] + b[3]) / 2,
          (b[1] + b[4]) / 2,
          (b[2] + b[5]) / 2,
          Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2,
        )
      )
        return;
      const F = new Float32Array(r.v);
      for (let i = 0; i < F.length; i += 8)
        if (hits(F[i], F[i + 1], F[i + 2])) {
          r.i = r.i.subarray(0, 0);
          removed++;
          break;
        }
      return;
    }
    if (!L || !L.length) return;
    const info = r.seen || r.info,
      test = new Set();
    L.forEach((i, m) => {
      if (want(i, jobs[q]) && near(info[m * 6 + 1], info[m * 6 + 2], info[m * 6 + 3], info[m * 6 + 4])) test.add(i);
    });
    if (!test.size) return;
    const F = new Float32Array(r.v),
      W = new Uint32Array(r.v),
      gone = new Set();
    for (let i = 0; i < F.length; i += 8) {
      const id = W[i + 7] & 0xffff;
      if (test.has(id) && hits(F[i], F[i + 1], F[i + 2])) {
        gone.add(id);
        test.delete(id);
        if (!test.size) break;
      }
    }
    if (!gone.size) return;
    removed += gone.size;
    const I = r.i;
    let o = 0;
    for (let e = 0; e < I.length; e += 3) {
      if (gone.has(W[I[e] * 8 + 7] & 0xffff)) continue;
      I[o++] = I[e];
      I[o++] = I[e + 1];
      I[o++] = I[e + 2];
    }
    r.i = I.subarray(0, o);
  });
  return removed;
}
