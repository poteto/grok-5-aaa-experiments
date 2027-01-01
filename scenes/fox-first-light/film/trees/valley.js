import { SPUR } from '../rsculpt/spurs.js';

import { rng, hash2, vnoise, fbm, clamp, sat, lerp, sstep, TAU, un8, sn8, Buf } from './util.js';
import { clearTest, readZones } from './place.js';
import { forestCover } from '../rvalley/wood-cover.js';
import { VKEEP, vkeepOld } from '../rvalley/lead-keep.js';
import { clearPeaks, pickPeak } from '../rvalley/lead-peaks.js';
import { plantForest, keepWedge, wideWedge } from '../rvalley/wood-plant.js';

const SW = 12;

export const VALLEY = {
  on: 1,
  v: 1,
  from: 150,
  reach: 4200,
  size: 0.88,
  nearSize: 0.88,
  farSize: 0.95,
  cover: 0.88,
  grove: 1.6,
  dense: 1.05,
  conifer: 0.93,
  join: 1.3,
  full: 0.75,
  band: 0,
  line: 0.33,
  rag: 1,
  edge: 0.2,
  budget: 9000,
  glimpse: -0.25,
  paint: 3600,
  glimpseTo: 420,
  close: 1,
  closeFrom: 150,
  lens: 0.45,
  canopy: 1,
  cardFrom: 250,
  part: 1,
  closeTo: 800,
  blocks: 1,
  swap: 1,
  scatter: 1,
  guard: 1.25,
};

const CON = ['spruce2', 'fir1', 'spruce1', 'fir4', 'fir2', 'spruce3', 'fir3'];
const BIR = ['pole1', 'pole2', 'mature5', 'mature1', 'mature3', 'downy'];
const TIERS = [
  { n: 5, R: 3.8, keep: 0.85, sp: 6.4 },
  { n: 11, R: 6.2, keep: 0.6, sp: 10.5 },
  { n: 22, R: 9.5, keep: 0.4, sp: 16 },
  { n: 46, R: 15.5, keep: 0.25, sp: 27 },
];
const TIER_TO = [380, 800, 1500, 1e9];
const BODIES = [];

TIERS.push({ n: 1, R: 0.01, keep: 1.0, sp: 3.4, one: 1 });
for (let t = 0; t < TIERS.length; t++) {
  const nc = TIERS[t].one ? 3 : 2,
    nb = t === 3 ? 0 : 1;
  for (let k = 0; k < nc; k++) BODIES.push({ name: `valeC${t}${k}`, tier: t, kind: 'spruce' });
  for (let k = 0; k < nb; k++) BODIES.push({ name: `valeB${t}${k}`, tier: t, kind: 'birch' });
}
export const CON_H = [8, 17.5],
  BIR_H = [9.5, 14];

export function buildValley(lib) {
  const find = (l) => l.map((n) => lib.find((t) => t.name === n)).filter(Boolean);
  const con = find(CON),
    bir = find(BIR);
  if (!con.length || !bir.length) return [];
  const ch = (w, k) => ((w >>> (k * 8)) & 255) / 255;
  return BODIES.map((S, si) => {
    const T = TIERS[S.tier],
      R = rng(4100 + si * 57),
      parts = [];
    let total = 0,
      hs = 0;
    const n = S.kind === 'birch' && !T.one ? [3, 5, 9, 20][S.tier] : T.n,
      a0 = R() * TAU;
    const nk = S.tier < 1 || T.one ? 1 : S.tier === 1 ? 2 : S.tier === 2 ? 3 : 5,
      knots = [];
    for (let k = 0; k < nk; k++) {
      const a = a0 + k * 2.4,
        d = nk > 1 ? T.R * 0.55 : 0;
      knots.push([Math.cos(a) * d, Math.sin(a) * d, nk === 1 ? 1 : k === 0 ? 1.2 : R.r(0.75, 1.1)]);
    }
    const perm = [...Array(n).keys()];
    for (let k = n - 1; k > 0; k--) {
      const j = Math.floor(R() * (k + 1));
      [perm[k], perm[j]] = [perm[j], perm[k]];
    }
    for (let k = 0; k < n; k++) {
      const birch = S.kind === 'birch' || (S.mixed && R() < S.mixed);
      const src = birch ? bir : con,
        t = T.one
          ? birch
            ? bir[3 % bir.length]
            : con[[0, 2, 1][si % 3] % con.length]
          : src[(k + si * 3) % src.length];
      const a = a0 + k * 2.4 + R.r(-0.3, 0.3);
      let d = T.R * Math.sqrt((k + 0.3) / n) * R.r(0.85, 1.1);
      let x = Math.cos(a) * d,
        z = Math.sin(a) * d;
      let K = knots[0],
        bd = 1e9;
      for (const q of knots) {
        const e = Math.hypot(q[0] - x, q[1] - z);
        if (e < bd) {
          bd = e;
          K = q;
        }
      }
      const [h0, h1] = birch ? BIR_H : CON_H;
      const u = T.one ? 0.5 : (perm[k] + R()) / n;
      const h = lerp(h0, h1, u) * K[2] * (S.tier > 1 && !T.one ? lerp(1.06, 0.9, d / T.R) : 1);
      hs += h;
      const s = h / (t.h - Math.max(0, t.clo - 1.5) * (birch ? 0 : 0.7));
      const sink = birch ? 0.2 : Math.max(0, t.clo - 1.5) * 0.7 * s;
      parts.push({
        t,
        x,
        z,
        y: -sink - R.r(0, 0.4),
        s,
        h,
        birch,
        rot: R() * TAU,
        w: T.one ? 1.05 : birch ? R.r(0.7, 0.9) : R.r(0.95, 1.25),
        keep: T.one ? 1 : birch ? Math.min(1, T.keep * 1.2) : T.keep,
      });
      total += t.bake[1] + 8;
    }
    const B = new Buf(SW, total);
    let top = 0;
    for (const P of parts) top = Math.max(top, P.t.h * P.s + P.y);
    for (const P of parts) {
      const t = P.t,
        F = t.strands,
        U = new Uint32Array(F.buffer, F.byteOffset, F.length),
        c = Math.cos(P.rot),
        s = Math.sin(P.rot);
      const tone = T.one ? 1 : P.birch ? R.r(0.7, 1.25) : R.r(0.75, 1.3),
        g = Math.sqrt(tone);
      const grp = S.tier && !T.one;
      const inner = grp ? 1 - Math.min(1, Math.hypot(P.x, P.z) / T.R) : 0;
      const q = Math.round((P.rot / TAU) * 3) % 3;
      const sideOf = (k) => {
        const a = (k / 3) * TAU;
        return grp ? (P.x * Math.cos(a) + P.z * Math.sin(a)) / T.R : 0;
      };
      const sides = [sideOf(0), sideOf(1), sideOf(2)];
      const grow = [1.03, 1.1, 1.22, 1.4, 1][S.tier];
      for (let i = t.bake[0]; i < t.bake[0] + t.bake[1]; i++) {
        const o = i * SW,
          w9 = U[o + 9],
          tpl = w9 & 255,
          bole = U[o + 10] >>> 24 === 255;
        const core = i < t.core[2][0] + t.core[2][1];
        const big = grp && S.tier > 1;
        if (bole) {
          if (!P.birch && grp) continue;
          if (big && P.rot > 3) continue;
        } else if (!T.one && R() > (tpl ? P.keep : core ? (big ? 0.4 : 1) : big ? 0.1 : 0.6)) continue;
        if (Math.max(F[o + 1], F[o + 5]) * P.s + P.y < -0.5) continue;
        const b = B.next();
        for (const e of [0, 4]) {
          const x = F[o + e] * P.s,
            y = F[o + e + 1] * P.s,
            z = F[o + e + 2] * P.s;
          B.f[b + e] = P.x + (c * x - s * z) * P.w;
          B.f[b + e + 1] = P.y + y;
          B.f[b + e + 2] = P.z + (s * x + c * z) * P.w;
          B.f[b + e + 3] =
            F[o + e + 3] * P.s * (tpl ? (P.birch ? 0.9 : grow) : T.one ? 1 : bole ? 1.3 + 0.4 * S.tier : 1.4);
        }
        const w8 = U[o + 8],
          hr = sat(B.f[b + 1] / P.h),
          hg = sat(B.f[b + 1] / top);
        let r = ch(w8, 0) * g,
          gg = ch(w8, 1) * g,
          bb = ch(w8, 2) * g;
        if (!P.birch) {
          r *= 0.95;
          gg *= 0.9;
          bb *= 1.12;
        } else if (bole) {
          r *= 0.8;
          gg *= 0.8;
          bb *= 0.82;
        } else {
          r *= 0.97;
          bb *= 1.06;
        }
        B.u[b + 8] = un8(r, gg, bb, ch(w8, 3) * (1 - 0.3 * inner) * lerp(0.6, 1.2, hr));
        const gain = Math.min(
          255,
          Math.round(
            (w9 >>> 24) *
              (tpl && !T.one ? (P.birch ? 1.3 : 1.0) / P.keep / (P.birch ? 0.85 : grow * grow * 0.9 + 0.1) : 1),
          ),
        );
        B.u[b + 9] = ((w9 & 0xffffff) | (gain << 24)) >>> 0;
        const w10 = U[o + 10],
          v = [ch(w10, 0), ch(w10, 1), ch(w10, 2)];
        const sv = (k) =>
          T.one
            ? v[(k - q + 3) % 3]
            : (0.2 + 0.9 * v[(k - q + 3) % 3]) *
              clamp(0.8 + 0.45 * sides[k] + 1.2 * (hg - 0.55) + 0.5 * (hr - 0.5), 0.2, 1.25);
        B.u[b + 10] = un8(sv(0), sv(1), sv(2), bole ? 254 / 255 : 0);
        let w11 = U[o + 11];
        if (w11 >>> 24 >= 2) {
          const sx = ((w11 << 24) >> 24) / 127,
            sy = ((w11 << 16) >> 24) / 127,
            sz = ((w11 << 8) >> 24) / 127;
          w11 = sn8(c * sx - s * sz, sy, s * sx + c * sz, (w11 >>> 24) / 127);
        }
        B.u[b + 11] = w11;
      }
      if (!P.birch && S.tier > 1 && !T.one) {
        const cr = t.cr * P.s * P.w * [0, 0, 0.5, 0.6][S.tier],
          y0 = 0.3,
          y1 = P.h * 0.92;
        const cx = P.x + (c * t.cx - s * t.cz) * P.s * P.w,
          cz = P.z + (s * t.cx + c * t.cz) * P.s * P.w;
        const N = 4;
        for (let k = 0; k < N; k++) {
          const u0 = k / N,
            u1 = (k + 1) / N,
            rad = (u) => cr * Math.pow(1 - u, 0.95) + 0.03,
            b = B.next();
          B.f.set([cx, lerp(y0, y1, u0), cz, rad(u0), cx, lerp(y0, y1, u1), cz, rad(u1)], b);
          const hg = sat(lerp(y0, y1, u0) / top),
            m = g * 0.95;
          B.u[b + 8] = un8(Math.sqrt(0.034) * m, Math.sqrt(0.045) * m, Math.sqrt(0.048) * m, lerp(0.4, 0.95, u0));
          B.u[b + 9] = (Math.round((255 * (S.tier ? 1.0 : 0.6)) / 4) << 24) >>> 0;
          const sv = (j) => clamp(0.45 + 0.4 * sides[j] + 1.0 * (hg - 0.5) + 0.4 * (u0 - 0.4), 0.12, 1);
          B.u[b + 10] = un8(sv(0), sv(1), sv(2), 0);
          B.u[b + 11] = 0;
        }
      }
    }
    const strands = B.out();
    let x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9;
    for (let i = 0; i < B.n; i++) {
      const o = i * SW,
        m = strands[o + 3];
      for (const e of [0, 4]) {
        x0 = Math.min(x0, strands[o + e] - m);
        x1 = Math.max(x1, strands[o + e] + m);
        z0 = Math.min(z0, strands[o + e + 2] - m);
        z1 = Math.max(z1, strands[o + e + 2] + m);
      }
    }
    const e = { v: new Float32Array(0), i: new Uint32Array(0) },
      birch = S.kind === 'birch';
    return {
      idx: lib.length + si,
      name: S.name,
      cls: 'valley',
      kind: S.kind,
      stand: Math.max(1, T.R),
      tier: S.tier,
      one: !!T.one,
      valley: 1,
      mixed: !!S.mixed,
      th: hs / n,
      wide: false,
      edge: false,
      h: top,
      r: 1,
      cr: T.R + 1.2,
      rr: T.R + 2,
      cx: 0,
      cz: 0,
      clo: birch ? 3 : 0.5,
      stems: T.n,
      meshes: [e, e, e],
      strands,
      core: [
        [0, 0],
        [0, 0],
        [0, 0],
      ],
      bole: 0,
      fine: [0, 0],
      mid: [0, 0],
      bake: [0, B.n],
      box: [x0, x1, z0, z1],
      opacity: birch ? 0.6 : T.one ? 0.8 : 0.9,
    };
  });
}

const yawOf = (c) => Math.atan2(c.target[0] - c.position[0], -(c.target[2] - c.position[2]));
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const isClose = (s) => !s.establish && s.cam.fovY < 20;

export function valleyFrame(shots, V) {
  let wide = shots.filter((s) => !isClose(s) && Math.hypot(s.cam.position[0], s.cam.position[2]) < 200);
  const close = shots.filter(isClose);
  if (!wide.length && V.close) wide = close.filter((s) => Math.hypot(s.cam.position[0], s.cam.position[2]) < 200);
  if (!wide.length) return null;
  const hunt = close.filter((s) => s.leap || /hunt|pounce|leap/i.test(s.id || ''));
  const guards = hunt.length
    ? hunt
    : close
        .slice()
        .sort((a, b) => a.cam.fovY - b.cam.fovY)
        .slice(0, 1);
  const wedges = [],
    open = !!V.close,
    lenses = [];
  const widePpm = 540 / Math.tan((Math.max(wide[0].cam.fovY, V.close ? 30 : 0) * Math.PI) / 360);
  for (const s of close) {
    const full = guards.includes(s);
    const P = s.path || [s.cam],
      step = Math.max(1, Math.floor(P.length / 8));
    for (let k = 0; k < P.length + step; k += step) {
      const c = P[Math.min(k, P.length - 1)],
        fx = c.target[0] - c.position[0],
        fz = c.target[2] - c.position[2],
        l = Math.hypot(fx, fz) || 1;
      const tx = (Math.tan((c.fovY * Math.PI) / 360) * 16) / 9;
      if (open) {
        wedges.push({
          x: c.position[0],
          z: c.position[2],
          fx: fx / l,
          fz: fz / l,
          lo: -1.1 * tx,
          hi: 1.1 * tx,
          full: true,
          to: V.closeFrom,
        });
        lenses.push({
          x: c.position[0],
          z: c.position[2],
          fx: fx / l,
          fz: fz / l,
          tx: tx * 1.15,
          mag: 540 / Math.tan((c.fovY * Math.PI) / 360) / widePpm,
        });
      } else
        wedges.push({
          x: c.position[0],
          z: c.position[2],
          fx: fx / l,
          fz: fz / l,
          lo: (full ? -V.guard : V.glimpse) * tx,
          hi: V.guard * tx,
          full,
        });
    }
  }
  const mag = (x, z) => {
    let m = 1;
    for (const w of lenses) {
      const dx = x - w.x,
        dz = z - w.z,
        d = dx * w.fx + dz * w.fz;
      if (d > 0 && w.mag > m && Math.abs(-dx * w.fz + dz * w.fx) < w.tx * d + 20) m = w.mag;
    }
    return m;
  };
  const outside = (x, z) => {
    let m = 1e9;
    for (const w of wedges) {
      const dx = x - w.x,
        dz = z - w.z,
        d = dx * w.fx + dz * w.fz;
      if (d < 0) continue;
      const s = -dx * w.fz + dz * w.fx;
      m = Math.min(m, Math.max(w.lo * d - s, s - w.hi * d, w.to ? d - w.to : -1e9));
    }
    return m;
  };
  let ex = 0,
    ey = 0,
    ez = 0;
  for (const s of wide) {
    ex += s.cam.position[0] / wide.length;
    ey += s.cam.position[1] / wide.length;
    ez += s.cam.position[2] / wide.length;
  }
  const y0 = yawOf(wide[0].cam);
  let lo = 0,
    hi = 0;
  for (const s of open ? [...wide, ...close] : wide)
    for (const c of s.path || [s.cam]) {
      const a = wrapA(yawOf(c) - y0),
        h = Math.atan((Math.tan((c.fovY * Math.PI) / 360) * 16) / 9);
      lo = Math.min(lo, a - h);
      hi = Math.max(hi, a + h);
    }
  const axis = y0 + (lo + hi) / 2,
    half = Math.min(1.6, (hi - lo) / 2 + 0.2);
  const glimpse = (x, z) => {
    if (open) return mag(x, z) > 1.8;
    for (const w of wedges) {
      if (w.full) continue;
      const dx = x - w.x,
        dz = z - w.z,
        d = dx * w.fx + dz * w.fz;
      if (d < 0) continue;
      const s = -dx * w.fz + dz * w.fx;
      if (s > -w.hi * d - 6 && s < w.lo * d + 6) return true;
    }
    return false;
  };
  const eyes = open ? close.map((s) => s.cam.position) : [];
  return {
    ex,
    ey,
    ez,
    axis,
    half,
    view: (hi - lo) / 2,
    outside,
    glimpse,
    mag,
    eyes,
    hunt: open ? [] : guards.map((s) => s.id),
    wedges,
  };
}

const inSpurs = (t) => {
  const R = Math.hypot(t.x, t.z),
    b = Math.atan2(t.x, -t.z);
  return R > 850 && R < 3000 && b > -1.3 && b < 0.2;
};
const lobe = (a, e, d, s) => {
  const ld = Math.log(d),
    u = a * 22 + e * 14 + ld * 2.2,
    v = e * 48 + ld * 1.7;
  const w = (vnoise(u * 0.8, v * 0.8, s + 1) - 0.5) * 1.2;
  return (
    (vnoise(u + w, v - w, s) - 0.5) * 1.0 +
    (vnoise(u * 2.6 - w, v * 2.4 + w, s + 2) - 0.5) * 0.6 +
    (vnoise(u * 6.5, v * 6, s + 3) - 0.5) * 0.35
  );
};
function readLayers(out, lib, F, V) {
  const n = out.length,
    { ex, ey, ez, axis, half } = F;
  const da = 0.012,
    NA = Math.ceil((2 * half) / da) + 1,
    cols = Array.from({ length: NA }, () => []);
  const D = new Float32Array(n),
    A = new Float32Array(n),
    E0 = new Float32Array(n),
    E1 = new Float32Array(n),
    WA = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = out[i],
      B = lib[t.a],
      dx = t.x - ex,
      dz = t.z - ez,
      d = Math.max(20, Math.hypot(dx, dz));
    D[i] = d;
    A[i] = wrapA(Math.atan2(dx, -dz) - axis);
    E0[i] = (t.y - ey) / d;
    E1[i] = (t.y + B.th * t.s * 0.95 - ey) / d;
    WA[i] = Math.max(da * 0.6, (B.stand * t.s * 0.9) / d);
    const j0 = Math.max(0, Math.floor((A[i] - WA[i] + half) / da)),
      j1 = Math.min(NA - 1, Math.floor((A[i] + WA[i] + half) / da));
    for (let j = j0; j <= j1; j++) cols[j].push(i);
  }
  const colOf = (i) => clamp(Math.floor((A[i] + half) / da), 0, NA - 1);
  const OVER = new Float32Array(n).fill(1),
    JUMP = new Float32Array(n),
    RANK = new Float32Array(n).fill(0.5),
    SPAN = new Float32Array(n),
    LIFT = new Float32Array(n),
    LD = new Float32Array(n);
  const drop = new Uint8Array(n);
  const part = V.part || 0;
  const info = cols.map((list) => {
    list.sort((p, q) => D[p] - D[q]);
    const L = [];
    let cur = null;
    for (const i of list) {
      if (!cur || D[i] > cur.d1 * 1.18 + 40) {
        cur = { d0: D[i], d1: D[i], lo: E0[i], hi: E1[i], m: [] };
        L.push(cur);
      }
      cur.d1 = D[i];
      cur.lo = Math.min(cur.lo, E0[i]);
      cur.hi = Math.max(cur.hi, E1[i]);
      cur.m.push(i);
    }
    return L;
  });
  for (let j = 0; j < NA; j++) {
    let crest = -1e9,
      cd = 0;
    const a = -half + (j + 0.5) * da;
    for (const Ly of info[j]) {
      const span = Math.max(Ly.hi - Ly.lo, 0.004);
      const has = cd > 0,
        jump = has ? Math.log(Ly.d0 / cd) : 0;
      const base = has ? Math.max(crest, Ly.lo) : Ly.lo,
        vis = Math.max(Ly.hi - base, 0.004);
      const gate = sstep(0.3, 0.55, vnoise(a * 8 + Ly.d0 / 900, 2.7, 131));
      const gap = has
        ? Math.min(0.03, vis * 0.45) *
          part *
          gate *
          sstep(0.18, 0.4, jump) *
          sstep(0.012, 0.03, vis) *
          sstep(250, 600, Ly.d0)
        : 0;
      const farK = sstep(500, 1500, Ly.d0),
        ph = 0;
      let top = -1e9;
      for (const i of Ly.m) {
        if (colOf(i) !== j) continue;
        const over = has ? E0[i] - crest : 1;
        OVER[i] = over;
        JUMP[i] = jump;
        RANK[i] = sat((E0[i] - base) / vis);
        SPAN[i] = vis;
        LIFT[i] = sat((E0[i] - Ly.lo) / span);
        LD[i] = Math.sqrt(Ly.d0 * Ly.d1);
        if (part <= 0) continue;
        if (out[i]._sp) {
          const q = lobe(A[i], E0[i], D[i], 140) + (hash2(i, 3, 136) - 0.5) * 0.12;
          const g2 = has ? Math.min(0.02, vis * 0.35) * part * sstep(0.18, 0.4, jump) * sstep(0.012, 0.03, vis) : 0;
          if (g2 > 0.002 && over + (E1[i] - E0[i]) * 0.3 < g2 * (0.6 + 3.5 * lobe(A[i], 0.3, D[i], 150))) drop[i] = 1;
          const u2 = A[i] + 0.5 * (E0[i] - base);
          const brk2 = vnoise(u2 * 10, Math.log(D[i]) * 2.5, 133);
          if (brk2 + q * 0.7 < lerp(0.1, 0.3, farK)) drop[i] = 1;
          continue;
        }
        const r = vnoise(a * 70, E0[i] * 90, 132) - 0.5;
        if (gap > 0.002 && over + (E1[i] - E0[i]) * 0.3 < gap * (1 + 0.8 * r)) drop[i] = 1;
        const u = a + 0.5 * (E0[i] - base);
        const brk = vnoise(u * 10 + ph, Math.log(D[i]) * 2.5, 133) * 0.8 + vnoise(u * 45 + ph, E0[i] * 40, 134) * 0.2;
        const cut = lerp(0.12, 0.36, farK) * (0.6 + 0.4 * Math.min(part, 1.5)) * sstep(0, 0.5, part);
        if (brk + 0.06 * r - 0.08 * Math.abs(RANK[i] - 0.4) < cut) drop[i] = 1;
      }
      for (const i of Ly.m) if (!drop[i] || colOf(i) !== j) top = Math.max(top, E1[i]);
      if (top > crest) {
        crest = top;
        cd = Ly.d1;
      }
    }
  }
  for (let i = 0; i < n; i++) if (!LD[i]) LD[i] = D[i];
  return { D, A, E0, E1, OVER, JUMP, RANK, SPAN, LIFT, LD, drop };
}

const pack3 = (a, b, c) =>
  2 + Math.round(sat(a) * 255) + 256 * Math.round(sat(b) * 255) + 65536 * Math.round(sat(c) * 127);

function closeSeen(L, V) {
  const views = (L.place?.views || []).filter((v) => /stalk|listen|catch/i.test(v.id || '') && !v.leap && v.cam);
  const W = views.map((v) => {
    const c = v.cam,
      fx = c.target[0] - c.position[0],
      fz = c.target[2] - c.position[2],
      l = Math.hypot(fx, fz) || 1;
    const tx = (Math.tan((c.fovY * Math.PI) / 360) * 16) / 9,
      sw = v.sweep || [0, 0];
    return { x: c.position[0], z: c.position[2], fx: fx / l, fz: fz / l, lo: (sw[0] - 1) * tx, hi: (sw[1] + 1) * tx };
  });
  return (x, z) => {
    let m = 0;
    for (const w of W) {
      const dx = x - w.x,
        dz = z - w.z,
        d = dx * w.fx + dz * w.fz;
      if (d < 20) continue;
      const s = (-dx * w.fz + dz * w.fx) / d,
        off = Math.max(w.lo - s, s - w.hi);
      m = Math.max(m, (1 - sstep(0.02, 0.08, off)) * (1 - sstep(V.closeTo * 0.8, V.closeTo * 1.3, d)));
    }
    return m;
  };
}

const BLOCKS = [
  [-8, 110, -270, -130],
  [60, 185, -535, -440],
];
const inBlock = (t) => BLOCKS.some((b) => t.x > b[0] && t.x < b[1] && t.z > b[2] && t.z < b[3]);

function shadeMass(out, lib, L, ex, ez, V, Ly) {
  out.forEach((t, i) => {
    t._ly = i;
  });
  out = out.filter((t, i) => !Ly.drop[i]);
  const n = out.length;
  if (!n) return out;
  const sun = L.sun?.dir || [-0.57, 0.13, -0.81],
    sl = Math.hypot(sun[0], sun[2]) || 1,
    sx = sun[0] / sl,
    sz = sun[2] / sl,
    tanE = Math.max(0.06, sun[1] / sl);
  const R = new Float32Array(n),
    TH = new Float32Array(n),
    W8 = new Float32Array(n);
  const CS = 32,
    grid = new Map(),
    key = (i, j) => i * 100003 + j;
  for (let i = 0; i < n; i++) {
    const t = out[i],
      A = lib[t.a];
    R[i] = Math.max(2, A.stand * t.s * t.girth);
    TH[i] = A.th * t.s;
    W8[i] = A.kind === 'birch' ? 0.4 : 1;
    const k = key(Math.floor(t.x / CS), Math.floor(t.z / CS));
    let l = grid.get(k);
    if (!l) grid.set(k, (l = []));
    l.push(i);
  }
  const each = (x, z, r, f) => {
    const i0 = Math.floor((x - r) / CS),
      i1 = Math.floor((x + r) / CS),
      j0 = Math.floor((z - r) / CS),
      j1 = Math.floor((z + r) / CS);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const l = grid.get(key(i, j));
        if (l) for (const q of l) f(q);
      }
  };
  const ENC = new Float32Array(n),
    FRONT = new Float32Array(n),
    S0 = new Float32Array(n),
    S1 = new Float32Array(n),
    BACK = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = out[i],
      r = R[i],
      h = TH[i],
      sp = r * 1.75;
    let vx = t.x - ex,
      vz = t.z - ez;
    const vl = Math.hypot(vx, vz) || 1;
    vx /= vl;
    vz /= vl;
    let enc = 0,
      front = 0,
      back = 0,
      o0 = 0,
      o1 = 0;
    each(t.x, t.z, sp * 2.2, (j) => {
      if (j === i) return;
      const u = out[j],
        dx = u.x - t.x,
        dz = u.z - t.z,
        d = Math.hypot(dx, dz),
        s2 = (r + R[j]) * 0.875;
      const w = Math.exp(-(d * d) / (s2 * s2 * 1.6)) * W8[j];
      enc += w;
      const al = dx * vx + dz * vz,
        ac = Math.abs(-dx * vz + dz * vx);
      const lat = Math.exp(-(ac * ac) / (s2 * s2));
      if (al < 0) front += lat * Math.exp(al / (s2 * 1.3)) * W8[j] * sat((u.y + TH[j] - t.y) / h);
      else back += lat * Math.exp(-al / (s2 * 1.3)) * W8[j];
    });
    for (let k = 1; k <= 6; k++) {
      const d = Math.max(sp, 6) * (0.2 + k * 0.8);
      const px = t.x + sx * d,
        pz = t.z + sz * d,
        rr = sp * (0.8 + 0.15 * k);
      each(px, pz, rr * 1.5, (j) => {
        if (j === i) return;
        const u = out[j],
          e = Math.hypot(u.x - px, u.z - pz);
        if (e > rr * 1.5) return;
        const w = Math.exp(-(e * e) / (rr * rr)) * W8[j] * Math.min(1.5, ((R[j] * 1.75) / rr) ** 2);
        const top = u.y + TH[j] * 0.9;
        o0 += w * sstep(-h * 0.3, h * 0.5, top - (t.y + h * 0.3 + d * tanE));
        o1 += w * sstep(-h * 0.3, h * 0.5, top - (t.y + h * 0.85 + d * tanE * 1.6));
      });
    }
    ENC[i] = sat(enc / 4.5);
    FRONT[i] = sat(front / 1.1);
    BACK[i] = sat(back / 1.1);
    S0[i] = 0.2 + 0.8 * Math.exp(-o0 * 0.6);
    S1[i] = 0.45 + 0.55 * Math.exp(-o1 * 0.5);
  }
  const MIST = new Float32Array(n),
    RK = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const q = out[i]._ly,
      jump = sstep(0.15, 0.6, Ly.JUMP[q]);
    MIST[i] = jump * (1 - sstep(0.0, Math.max(0.02, Ly.SPAN[q] * 0.8), Ly.OVER[q]));
    RK[i] = lerp(0.6, sat(Ly.RANK[q] * 1.25), sstep(0.008, 0.025, Ly.SPAN[q]));
  }
  const SRC = [ENC, FRONT, S0, S1, MIST, RK];
  const sm = SRC.map(() => new Float32Array(n));
  const SIDE = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = out[i],
      rr = R[i] * 2.6;
    let ws = 0;
    const acc = [0, 0, 0, 0, 0, 0, 0];
    each(t.x, t.z, rr * 1.6, (j) => {
      const u = out[j],
        d = Math.hypot(u.x - t.x, u.z - t.z);
      if (d > rr * 1.6 || Math.abs(u.y - t.y) > rr * 1.5) return;
      const w = Math.exp(-(d * d) / (rr * rr));
      ws += w;
      for (let c = 0; c < 6; c++) acc[c] += w * SRC[c][j];
      acc[6] += w * u.side;
    });
    for (let c = 0; c < 6; c++) sm[c][i] = lerp(SRC[c][i], acc[c] / ws, c < 4 ? 0.7 : 0.5);
    SIDE[i] = lerp(t.side, acc[6] / ws, 0.7);
  }
  const seen = V.closeTo > 0 ? closeSeen(L, V) : () => 0;
  for (let i = 0; i < n; i++) {
    const t = out[i],
      A = lib[t.a],
      d = Math.hypot(t.x - ex, t.z - ez);
    const card = A.kind !== 'birch' && !A.one && d >= V.cardFrom ? 1 : 0;
    const fd = Ly.LD[t._ly],
      ld = Math.exp(lerp(Math.log(d), Math.log(fd), 0.5));
    const depth = sat(Math.log(ld / 150) / Math.log(3000 / 150));
    const sp = !!t._sp;
    delete t._sp;
    const fill = sp ? t.tint : seen(t.x, t.z);
    const bury = sat(0.65 * sm[1][i] + 0.35 * sm[0][i]);
    const up = sat(sm[5][i]);
    const s8 = Math.floor(sat(t.seed) * 255);
    t.seed = 2 + s8 + 256 * ((sp ? 7 : A.tier) + 8 * card) + 4096 * Math.round(depth * 255);
    t.tint = pack3(t.tint, fill, up);
    t.lone = pack3(sm[2][i], sm[3][i], t.side * 0.5 + 0.5);
    t.side = pack3(SIDE[i] * 0.5 + 0.5, bury, sm[4][i]);
    delete t._fd;
    delete t._rim;
    delete t._up;
    delete t._band;
    delete t._g;
    delete t._ly;
  }
  return V.blocks ? out.filter((t) => !inBlock(t)) : out;
}

export function plantValley(L, lib, trees, shots, opt = {}) {
  const given = opt.v >= 1 ? opt : { on: opt.on ?? 1, seed: opt.seed, farR: opt.farR };
  const V = { ...VALLEY, ...given };
  if (!V.on) return null;
  const F = valleyFrame(shots, V);
  if (!F) return null;
  const sets = TIERS.map((_, t) => {
    const l = lib.map((a, i) => (a.valley && a.tier === t ? i : -1)).filter((i) => i >= 0);
    return {
      C: l.filter((i) => lib[i].kind !== 'birch' && !lib[i].mixed),
      B: l.filter((i) => lib[i].kind === 'birch'),
      M: l.filter((i) => lib[i].mixed),
    };
  });
  if (!sets[0].C.length) return null;
  const H = L.height,
    rock = L.rock || (() => 0),
    R = rng((opt.seed || 17) * 3 + 101);
  const { ex, ey, ez, axis, half } = F;
  const at = (d, a) => [ex + Math.sin(axis + a) * d, ez - Math.cos(axis + a) * d];
  const polar = (x, z) => {
    const dx = x - ex,
      dz = z - ez;
    return [Math.hypot(dx, dz), wrapA(Math.atan2(dx, -dz) - axis)];
  };
  const reach = V.reach;
  const start = (x, z) => V.from + 30 * (vnoise(x / 40, z / 40, 91) - 0.5);
  const inZone = (x, z, pad = 0) => {
    const [d, a] = polar(x, z);
    if (d < start(x, z) || Math.abs(a) > half) return false;
    return F.outside(x, z) > pad + 4 + d * 0.01;
  };
  const drop = new Uint8Array(trees.length);
  let dropped = 0;
  const kept = [],
    swapped = [];
  const WOOD = V.canopy && V.groves !== 0,
    keepW = WOOD ? keepWedge(opt.film) : () => 1;
  const lone = WOOD ? (L.heroes || []).filter((h) => /near shoulder/.test(h.note || '')) : [];
  trees.forEach((t, i) => {
    const A = lib[t.a];
    if (WOOD && t.hero && !t.wood && lone.some((h) => Math.abs(h.x - t.x) < 1 && Math.abs(h.z - t.z) < 1)) {
      drop[i] = 1;
      dropped++;
      return;
    }
    if (
      WOOD &&
      !t.wood &&
      !t.caster &&
      t.x < -24 &&
      t.z < -50 &&
      Math.hypot(t.x, t.z) > 75 &&
      Math.hypot(t.x, t.z) < 600 &&
      keepW(t.x, t.z) < 0.5 &&
      (!t.hero || A.h * t.s < 10)
    ) {
      drop[i] = 1;
      dropped++;
      return;
    }
    if (!t.hero && inZone(t.x, t.z, A.cr * t.s * t.girth)) {
      drop[i] = 1;
      dropped++;
    } else if (
      t.hero &&
      !t.caster &&
      A.kind !== 'birch' &&
      !A.stand &&
      V.swap &&
      Math.hypot(t.x - ex, t.z - ez) > 50 &&
      F.outside(t.x, t.z) > 4 &&
      Math.abs(polar(t.x, t.z)[1]) < half
    ) {
      drop[i] = 1;
      swapped.push(t);
      kept.push(t);
    } else if (Math.hypot(t.x - ex, t.z - ez) > V.from - 40) kept.push(t);
  });
  let ZN;
  try {
    ZN = readZones(L, L.place?.views || []);
  } catch {
    ZN = { open: null, vistas: [] };
  }
  const uc = clearTest(L);
  const room = (x, z, y) => {
    let m = Infinity;
    for (const W of ZN.vistas) if (W.at(x, z) > 0.4) m = Math.min(m, W.ceiling(x, z) - y);
    return m;
  };
  const rows = [];
  for (let d = V.from * 0.8; d < reach * 1.04; d += clamp(d * 0.016, 4, 50)) rows.push(d);
  const NR = rows.length,
    NA = Math.ceil((2 * half) / 0.009),
    da = (2 * half) / NA,
    NC = NR * NA;
  const HG = new Float32Array(NC),
    CV = new Float32Array(NC),
    SH = new Float32Array(NC),
    EL = new Float32Array(NC),
    HZ = new Float32Array(NC),
    RK = new Float32Array(NC);
  const rowOf = (d) => {
    let lo = 0,
      hi = NR - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (rows[m] <= d) lo = m;
      else hi = m;
    }
    return lo;
  };
  const colOf = (a) => clamp(Math.floor((a + half) / da), 0, NA - 1);
  const angOf = (j) => -half + (j + 0.5) * da;
  const cov = (x, z) => {
    const c = L.cover(x, z) || {},
      b = c.birch || 0,
      s = c.spruce || 0;
    return [b + s, c.share ?? s / Math.max(1e-3, b + s)];
  };
  for (let j = 0; j < NA; j++) {
    const a = angOf(j);
    let hz = -1e9;
    for (let d = 6; d < rows[0]; d *= 1.08) {
      const [x, z] = at(d, a);
      hz = Math.max(hz, (H(x, z) - ey) / d);
    }
    for (const E of F.eyes) {
      if (Math.hypot(E[0] - ex, E[2] - ez) < 3 && E[1] <= ey) continue;
      let h2 = -1e9;
      for (let d = 6; d < rows[0]; d *= 1.1) {
        const [x, z] = at(d, a);
        const dd = Math.max(4, Math.hypot(x - E[0], z - E[2]));
        h2 = Math.max(h2, (E[1] + ((H(x, z) - E[1]) / dd) * (dd + rows[0] - d) - ey) / rows[0]);
      }
      hz = Math.min(hz, h2);
    }
    for (let i = 0; i < NR; i++) {
      const d = rows[i],
        [x, z] = at(d, a),
        y = H(x, z),
        c = i * NA + j;
      const [w, sh] = cov(x, z),
        rk = rock(x, z);
      HG[c] = y;
      RK[c] = rk;
      CV[c] = Math.min(1, w) * (1 - sstep(0.5, 0.85, rk));
      SH[c] = sh;
      EL[c] = (y - ey) / d;
      HZ[c] = hz;
      hz = Math.max(hz, EL[c]);
    }
  }
  let floor = 1e9,
    peak = -1e9;
  for (let i = 0; i < NR; i++)
    for (let j = 0; j < NA; j++) {
      const y = HG[i * NA + j];
      if (Math.abs(angOf(j)) < half * 0.6) floor = Math.min(floor, y);
      peak = Math.max(peak, y);
    }
  const M = L.massif,
    hasM = M && isFinite(M.x) && isFinite(M.z);
  if (hasM)
    for (let k = 0; k < 9; k++) {
      const r = k ? Math.min(M.r || 1000, 1500) * 0.3 : 0,
        a = (k / 8) * TAU;
      peak = Math.max(peak, H(M.x + Math.cos(a) * r, M.z + Math.sin(a) * r));
    }
  const relief = peak - floor,
    cap = V.line > 0 && relief > 300 ? floor + V.line * relief : Infinity;
  const capAt = (x, z, a) =>
    cap +
    relief *
      V.rag *
      (0.12 * (vnoise(a * 7 + 3, 1.5, 61) - 0.5) +
        0.14 * (vnoise(a * 30, 7.5, 62) - 0.5) +
        0.07 * (vnoise(a * 95, 3.5, 64) - 0.5) +
        0.03 * (vnoise(x / 300, z / 300, 63) - 0.5));
  const capG = (x, z, a, c) => capAt(x, z, a) - relief * 0.07 * V.rag * GUL[c];
  const rangeD = hasM ? Math.hypot(M.x - ex, M.z - ez) : 4000;
  const bandD = V.band > 0 ? V.band : clamp(rangeD * 0.47, 1200, 2600);
  const segs = [],
    FACE = new Int32Array(NC).fill(-1),
    SEG = new Int32Array(NC).fill(-1);
  const cols = [];
  for (let j = 0; j < NA; j++) {
    const list = [];
    let s = null,
      miss = 0;
    for (let i = 0; i < NR; i++) {
      const c = i * NA + j,
        vis = EL[c] > HZ[c] + 1e-5;
      if (vis) {
        if (!s) {
          s = { id: segs.length, j, i0: i, i1: i, e0: HZ[c], e1: EL[c] };
          segs.push(s);
          list.push(s);
        }
        s.i1 = i;
        s.e1 = EL[c];
        miss = 0;
      } else if (s && ++miss > 2) s = null;
    }
    cols.push(list);
  }
  const par = segs.map((s) => s.id),
    root = (i) => (par[i] === i ? i : (par[i] = root(par[i])));
  for (let j = 1; j < NA; j++)
    for (const s of cols[j])
      for (const t of cols[j - 1]) {
        const o = Math.min(s.i1, t.i1) - Math.max(s.i0, t.i0);
        if (o >= 0 || (o >= -2 && Math.abs(s.e1 - t.e1) < 0.01)) par[root(s.id)] = root(t.id);
      }
  const faces = [],
    fid = new Map();
  for (const s of segs) {
    const r = root(s.id);
    let f = fid.get(r);
    if (!f) {
      f = { id: faces.length, segs: [], j0: s.j, j1: s.j, area: 0, dsum: 0, col: new Map() };
      fid.set(r, f);
      faces.push(f);
    }
    s.f = f.id;
    f.segs.push(s);
    f.j0 = Math.min(f.j0, s.j);
    f.j1 = Math.max(f.j1, s.j);
    const ar = Math.max(0, s.e1 - s.e0) * da;
    f.area += ar;
    f.dsum += ar * rows[(s.i0 + s.i1) >> 1];
    const q = f.col.get(s.j);
    if (q) {
      q.i0 = Math.min(q.i0, s.i0);
      q.i1 = Math.max(q.i1, s.i1);
      q.e0 = Math.min(q.e0, s.e0);
      q.e1 = Math.max(q.e1, s.e1);
    } else f.col.set(s.j, { i0: s.i0, i1: s.i1, e0: s.e0, e1: s.e1 });
    for (let i = s.i0; i <= s.i1; i++) {
      FACE[i * NA + s.j] = f.id;
      SEG[i * NA + s.j] = s.id;
    }
  }
  for (const s of segs)
    for (let i = s.i1 + 1; i < NR && i <= s.i1 + 3; i++) {
      const c = i * NA + s.j;
      if (FACE[c] >= 0 || EL[c] + 7 / rows[i] < HZ[c]) break;
      FACE[c] = s.f;
      SEG[c] = s.id;
    }
  const ENV = new Float32Array(NC),
    ESH = new Float32Array(NC),
    GUL = new Float32Array(NC),
    SLP = new Float32Array(NC);
  {
    const tmp = new Float32Array(NC),
      tw = new Float32Array(NC),
      ts = new Float32Array(NC);
    const RU = 7,
      RV = 5;
    for (let i = 0; i < NR; i++)
      for (let j = 0; j < NA; j++) {
        const c = i * NA + j;
        if (FACE[c] < 0) continue;
        let s = 0,
          n = 0,
          h = 0;
        for (let k = Math.max(0, j - RU); k <= Math.min(NA - 1, j + RU); k++) {
          const q = i * NA + k;
          if (FACE[q] !== FACE[c]) continue;
          const w = 1 - Math.abs(k - j) / (RU + 1);
          s += CV[q] * w;
          h += CV[q] * SH[q] * w;
          n += w;
        }
        tmp[c] = s;
        tw[c] = n;
        ts[c] = h;
        const k1 = Math.max(0, j - 5),
          k2 = Math.min(NA - 1, j + 5),
          span = (k2 - k1) * da * rows[i];
        GUL[c] = clamp((((HG[i * NA + k1] + HG[i * NA + k2]) / 2 - HG[c]) / span) * 10, -1, 1);
        const i1 = Math.max(0, i - 1),
          i2 = Math.min(NR - 1, i + 1);
        SLP[c] = Math.hypot(
          (HG[i2 * NA + j] - HG[i1 * NA + j]) / (rows[i2] - rows[i1]),
          (HG[i * NA + Math.min(NA - 1, j + 1)] - HG[i * NA + Math.max(0, j - 1)]) / (2 * da * rows[i]),
        );
      }
    for (let i = 0; i < NR; i++)
      for (let j = 0; j < NA; j++) {
        const c = i * NA + j;
        if (FACE[c] < 0) continue;
        let s = 0,
          n = 0,
          h = 0;
        for (let k = Math.max(0, i - RV); k <= Math.min(NR - 1, i + RV); k++) {
          const q = k * NA + j;
          if (FACE[q] !== FACE[c]) continue;
          const w = 1 - Math.abs(k - i) / (RV + 1);
          s += tmp[q] * w;
          n += tw[q] * w;
          h += ts[q] * w;
        }
        ENV[c] = s / Math.max(n, 1e-6);
        ESH[c] = h / Math.max(s, 1e-6);
      }
  }
  const MASK = new Float32Array(NC).fill(-1),
    MID = new Int32Array(NC).fill(-1),
    UP = new Float32Array(NC);
  const masses = [];
  const fillK = clamp(V.cover, 0.1, 1);
  let nF = 0;
  for (const f of faces) {
    if (f.area <= 0) continue;
    f.d = f.dsum / f.area;
    let w0 = 1e9,
      w1 = -1,
      wsum = 0,
      shs = 0,
      wn = 0,
      topW = -1e9;
    for (const [j, q] of f.col) {
      let m = 0;
      for (let i = q.i0; i <= q.i1; i++) {
        const c = i * NA + j;
        m = Math.max(m, ENV[c]);
        wsum += ENV[c];
        shs += ESH[c] * ENV[c];
        wn++;
        if (CV[c] > V.edge) topW = Math.max(topW, HG[c]);
      }
      if (m > 0.12) {
        w0 = Math.min(w0, j);
        w1 = Math.max(w1, j);
      }
    }
    if (w1 < 0 && !(V.full > 0)) continue;
    if (V.full > 0) {
      w0 = f.j0;
      w1 = f.j1;
    }
    const v0 = Math.max(w0, colOf(-F.view - 0.05)),
      v1 = Math.min(w1, colOf(F.view + 0.05));
    if (v1 > v0) {
      w0 = v0;
      w1 = v1;
    }
    const span = (w1 - w0 + 1) * da,
      Q = rng(f.id * 31 + (opt.seed || 17) * 7 + 3);
    const far = sstep(bandD * 0.8, bandD * 1.15, f.d);
    f.far = far;
    f.sh = shs / Math.max(wsum, 1e-6);
    f.topW = topW;
    if (span < 0.03 && far < 0.5) continue;
    nF++;
    const mine = [];
    const add = (u0, u1, o = {}) => {
      const m = {
        id: masses.length,
        f,
        u0,
        u1,
        lo: Q.r(-0.2, 0.15),
        hi: Q.r(0.6, 0.95),
        lean: Q.r(-0.5, 0.5),
        ph: Q() * 90,
        tone: Q.r(0.2, 0.8),
        h: Q.r(0.92, 1.08),
        n: 0,
        ...o,
      };
      masses.push(m);
      mine.push(m);
      return m;
    };
    const A0 = angOf(w0),
      A1 = angOf(w1);
    add(angOf(f.j0) - 0.05, angOf(f.j1) + 0.05, { band: 1, lo: -0.3, hi: 1.5 });
    if (far < 0.95) {
      const n = clamp(Math.round(span / (0.32 * V.grove) + Q.r(-0.3, 0.4)), 1, 3);
      const wts = [];
      let tot = 0;
      for (let k = 0; k < n; k++) {
        const w = Q.r(0.45, 1.6);
        wts.push(w);
        tot += w;
      }
      const take = clamp(fillK * 1.2, 0.2, 0.97),
        free = span * (1 - take);
      const gaps = [];
      let gt = 0;
      for (let k = 0; k <= n; k++) {
        const w = k === 0 || k === n ? Q.r(0, 0.8) : Q.r(0.7, 1.3);
        gaps.push(w);
        gt += w;
      }
      const prof = [];
      for (let j = w0; j <= w1; j++) {
        const q = f.col.get(j);
        let m = 0;
        if (q) for (let i = q.i0; i <= q.i1; i++) m += ENV[i * NA + j];
        prof.push(q ? m / (q.i1 - q.i0 + 1) : 0);
      }
      const mean = (u, len) => {
        let s = 0,
          c = 0;
        for (let k = Math.floor((u - A0) / da); k < (u + len - A0) / da; k++) {
          s += prof[k] || 0;
          c++;
        }
        return s / Math.max(1, c);
      };
      let u = A0,
        prev = A0 - 1;
      for (let k = 0; k < n; k++) {
        u += (free * gaps[k]) / gt;
        const len = (span * take * wts[k]) / tot;
        let bu = u,
          bs = mean(u, len);
        for (let o = -8; o <= 8; o++) {
          const uu = clamp(u + (o / 8) * free * 0.6, Math.max(A0, prev + 0.03), Math.max(A0, A1 - len));
          const sc = mean(uu, len) - Math.abs(o) * 0.004;
          if (sc > bs) {
            bs = sc;
            bu = uu;
          }
        }
        u = bu;
        prev = u + len;
        const m = add(u - (k === 0 && gaps[0] < 0.3 ? 0.04 : 0), u + len + (k === n - 1 && gaps[n] < 0.3 ? 0.04 : 0));
        if (V.full > 0) {
          if ((nF + k) % 2 === 0) {
            m.lo = -0.3;
            m.hi = Q.r(0.68, 0.82);
          } else {
            m.lo = Q.r(0.0, 0.15);
            m.hi = 1.4;
          }
        } else if ((nF + k) % 2) {
          m.lo = Q.r(0.08, 0.25);
          m.hi = Q.r(1.05, 1.3);
        } else {
          m.lo = -0.3;
          m.hi = Q.r(0.72, 0.95);
        }
        u += len;
      }
    }
    const sm = new Map();
    for (const [j] of f.col) {
      let a = 0,
        b = 0,
        n = 0;
      for (let k = j - 4; k <= j + 4; k++) {
        const q = f.col.get(k);
        if (q) {
          a += q.e0;
          b += q.e1;
          n++;
        }
      }
      sm.set(j, [a / n, b / n]);
    }
    for (let i = 0; i < NR; i++)
      for (let j = f.j0; j <= f.j1; j++) {
        const c = i * NA + j;
        if (FACE[c] !== f.id) continue;
        const a = angOf(j),
          d = rows[i],
          [e0, e1] = sm.get(j),
          tall = Math.max(e1 - e0, 0.012);
        const v = (Math.max(EL[c], e0) - e0) / tall;
        UP[c] = v;
        const [x, z] = at(d, a);
        const g = GUL[c];
        const below = cap < Infinity ? capG(x, z, a, c) - HG[c] : 1e9;
        if (below < 0) continue;
        const rag =
          (vnoise(a * 22 + f.id * 7, v * 1.5 + d / 400, 81) - 0.5) * 0.5 +
          (vnoise(a * 90 + f.id, EL[c] * 25, 82) - 0.5) * 0.45 +
          (vnoise(a * 200, EL[c] * 120 + f.id, 83) - 0.5) * 0.25;
        let best = -1,
          bm = null;
        for (const m of mine) {
          const len = m.u1 - m.u0,
            t = (a - m.u0) / len;
          if (t < -0.3 || t > 1.3) continue;
          let s;
          const isFar = d + (vnoise(a * 9, 4.4, 86) - 0.5) * 500 > bandD;
          if (!!m.band !== isFar) continue;
          if (m.band) {
            const chute = vnoise(a * 16 + m.ph, EL[c] * 6, 84),
              fine = vnoise(a * 60 + m.ph, EL[c] * 10, 87);
            s = 0.3 + (chute - 0.3) * 2.5 + rag * 0.6;
            if (V.full > 0)
              s =
                Math.min(0.5 + (chute - 0.34) * 2.5, (fine - 0.36) * 3 + 0.7 * sat(below / (relief * 0.18))) +
                rag * 0.6 -
                0.5 * Math.max(0, g);
          } else {
            const tt = t + m.lean * (v - 0.5) * 0.25;
            const ends = Math.min(tt, 1 - tt) / Math.min(0.35, 0.07 / len + 0.12);
            const swell = (vnoise(a * 7 + m.ph, 3.3, 85) - 0.5) * 0.5;
            const hi = m.hi + swell + 0.3 * g + (fillK - 0.7) * 0.8,
              lo = m.lo - swell * 0.5 - 0.25 * g - (fillK - 0.7) * 0.8;
            const taper = sat(ends);
            const mid = (Math.max(lo, 0) + Math.min(hi, 1)) / 2;
            const H2 = lerp(mid, hi, 0.35 + 0.65 * taper),
              L2 = lerp(mid, lo, 0.35 + 0.65 * taper);
            s = Math.min(ends * 0.8, (H2 - v) * 2.2, (v - L2) * 2.2) + rag;
            if (V.full > 0) {
              const ch = vnoise(a * 14 + m.ph, EL[c] * 8 + d / 600, 88),
                gl = vnoise(a * 9 + m.ph * 2, EL[c] * 30 + d / 300, 89);
              s = Math.min(s, (ch - 0.27) * 3.2 + rag * 0.5, (gl - 0.22) * 3 + rag * 0.5);
            }
          }
          if (s > best) {
            best = s;
            bm = m;
          }
        }
        if (!bm) continue;
        const env = ENV[c],
          own = CV[c];
        let hold;
        if (bm.band)
          hold = Math.max(own * 1.2, (env - 0.1) * 1.8 * sstep(0.06, 0.18, SLP[c]) * (HG[c] < f.topW ? 1 : 0));
        else hold = Math.max(own * 1.2, (env + 0.02) * 2.4 * sstep(0.04, 0.12, SLP[c]) * V.join);
        if (V.full > 0) {
          const steep = 1 - sstep(0.85, 1.35, SLP[c] + rag * 0.3);
          const near = sstep(V.from + 40, V.from + 260, d);
          const fill = V.full * steep * lerp(0.1, 1, near) * (1 - 0.6 * sstep(0.55, 0.95, RK[c]));
          hold = Math.max(hold, fill);
        } else if (RK[c] > 0.6) hold = own;
        let s = Math.min(best, (hold - V.edge) * 3 + rag * 0.6);
        if (cap < Infinity && V.rag > 0) {
          const t = below / (relief * 0.12);
          if (t < 1)
            s = Math.min(
              s,
              (t - 0.25) * 1.5 +
                (vnoise(a * 140, EL[c] * 60, 90) - 0.5) * 1.6 +
                (vnoise(a * 45, EL[c] * 15, 92) - 0.5) * 1.2,
            );
        }
        if (s > 0) {
          MASK[c] = s;
          MID[c] = bm.id;
        }
      }
  }
  {
    const seen = new Uint8Array(NC);
    for (let c0 = 0; c0 < NC; c0++) {
      if (MID[c0] < 0 || seen[c0]) continue;
      const isl = [c0];
      seen[c0] = 1;
      let area = 0;
      for (let k = 0; k < isl.length; k++) {
        const c = isl[k],
          i = (c / NA) | 0,
          j = c % NA;
        area += Math.max(0, EL[c] - HZ[c]) * da + 2e-7;
        for (const [di, dj] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
          [2, 0],
          [-2, 0],
        ]) {
          const ii = i + di,
            jj = j + dj;
          if (ii < 0 || jj < 0 || ii >= NR || jj >= NA) continue;
          const q = ii * NA + jj;
          if (MID[q] >= 0 && !seen[q]) {
            seen[q] = 1;
            isl.push(q);
          }
        }
      }
      const far = masses[MID[c0]].band;
      if (area < (far ? 0.00004 : 0.00025))
        for (const c of isl) {
          MID[c] = -1;
          MASK[c] = -1;
        }
    }
  }
  const sun = L.sun?.dir || [-0.57, 0.13, -0.81],
    sl = Math.hypot(sun[0], sun[2]) || 1,
    sx = sun[0] / sl,
    sz = sun[2] / sl;
  const out = [];
  const keptGrid = new Map(),
    kk = (x, z) => Math.floor(x / 16) * 100003 + Math.floor(z / 16);
  for (const t of kept) {
    const k = kk(t.x, t.z);
    let l = keptGrid.get(k);
    if (!l) keptGrid.set(k, (l = []));
    l.push(t);
  }
  const crowded = (x, z, r) => {
    for (let u = -1; u <= 1; u++)
      for (let v = -1; v <= 1; v++) {
        const l = keptGrid.get(kk(x + u * 16, z + v * 16));
        if (l) for (const t of l) if (Math.hypot(t.x - x, t.z - z) < r + lib[t.a].cr * t.s * 0.6) return true;
      }
    return false;
  };
  const sites = [];
  const SW = SPUR.wood;
  if (SW) {
    const sm = { id: masses.length, f: faces[0], ph: 37, tone: 0.5, h: 1.2, n: 0, band: 1, spur: 1 };
    masses.push(sm);
    for (let i = 0; i < NR; i++)
      for (let j = 0; j < NA; j++) {
        const c = i * NA + j;
        if (FACE[c] < 0) continue;
        const [x, z] = at(rows[i], angOf(j));
        const w = SW(x, z, HG[c]);
        if (w === null) continue;
        if (w > 0.35) {
          MID[c] = sm.id;
          MASK[c] = (w - 0.3) * 3;
          ESH[c] = 1;
        } else {
          MID[c] = -1;
          MASK[c] = -1;
        }
      }
  }
  const ONE = TIERS.length - 1,
    oneTo = V.glimpseTo;
  const MAG = new Float32Array(NC).fill(1);
  if (V.close && V.lens > 0)
    for (let i = 0; i < NR; i++)
      for (let j = 0; j < NA; j++) {
        const c = i * NA + j;
        if (MID[c] < 0) continue;
        const [x, z] = at(rows[i], angOf(j));
        MAG[c] = Math.pow(F.mag(x, z), V.lens);
      }
  let magMax = 1;
  for (let c = 0; c < NC; c++) magMax = Math.max(magMax, MAG[c]);
  for (let tier = 0; tier < TIERS.length; tier++) {
    const sp0 = (TIERS[tier].sp * V.size) / Math.sqrt(V.dense);
    const d0 = tier && tier !== ONE ? TIER_TO[tier - 1] : V.from * 0.85,
      d1 = Math.min(reach, tier === ONE ? oneTo : TIER_TO[tier] * magMax);
    for (let dd = d0; dd < d1;) {
      const sp = sp0 * lerp(1, V.farSize, sstep(bandD * 0.7, bandD * 1.2, dd));
      const off = R();
      for (let aa = -half + (off * sp) / dd; aa < half; aa += sp / dd) {
        const d = dd + R() * sp,
          a = aa + ((R() - 0.5) * sp) / dd;
        const c = rowOf(d) * NA + colOf(a);
        if (MID[c] < 0) continue;
        if (tier !== ONE) {
          const de = d / MAG[c];
          if ((tier && de < TIER_TO[tier - 1]) || de >= TIER_TO[tier]) continue;
        }
        const s = MASK[c],
          m = masses[MID[c]];
        const rim = 1 - sstep(0.0, 0.45, s);
        if (rim > 0.6 && R() < (rim - 0.6) * 1.2) continue;
        const [x, z] = at(d, a);
        if ((d < oneTo && F.glimpse(x, z)) !== (tier === ONE)) continue;
        if (!inZone(x, z, 3)) continue;
        const far = sstep(bandD * 0.7, bandD * 1.2, d);
        const cl = fbm(a * 26 + m.ph, EL[c] * 60 + d / 200, 3, 77);
        const b = cl + 0.06 * (1 - sat(UP[c])) + 0.05 * rim + 0.12 * (0.5 - ESH[c]) + (R() - 0.5) * 0.34;
        sites.push({ x, z, d, a, c, tier, m, rim, far, b, w: TIERS[tier].n });
      }
      dd += sp;
    }
  }
  const BIAS = [1.2, 1.1, 0.7, 0, 1.1];
  for (let t = 0; t < TIERS.length; t++) {
    const sorted = sites.filter((s) => s.tier === t).sort((p, q) => q.b - p.b);
    const want = sets[t].B.length ? clamp((1 - clamp(V.conifer, 0, 1)) * BIAS[t], 0, 1) * sorted.length : 0;
    sorted.forEach((s, k) => {
      s.kind = k + 0.5 < want ? 0 : 1;
    });
  }
  for (const S of sites) {
    const { x, z, d, c, m, rim } = S;
    let tier = S.tier;
    if (rim > 0.5 && tier > 0 && tier !== ONE && R() < 0.5) tier--;
    const Q = sets[tier],
      list = S.kind ? Q.C : Q.B;
    const a = R.pick(list),
      A = lib[a];
    const cl = vnoise(x / (8 + d * 0.03) + m.ph, z / (8 + d * 0.03), 73);
    let k =
      m.h *
      lerp(1.05, 0.78, rim) *
      lerp(0.88, 1.12, cl) *
      lerp(1, V.farSize, S.far) *
      lerp(1, V.nearSize, 1 - sstep(350, 800, d));
    const y = H(x, z);
    if (cap < Infinity && !m.spur) {
      const top = capG(x, z, S.a, c);
      if (y > top) continue;
      k *= lerp(0.62, 1, sstep(0, relief * 0.1, top - y));
    }
    let s = V.size * k * (tier === ONE ? R.r(0.75, 1.25) : R.r(0.88, 1.12));
    const rad = A.cr * s;
    if (!inZone(x, z, rad)) continue;
    if (d < 700 && (uc(x, z, 0.5, A.h * s) || (ZN.open && ZN.open(x, z, rad * 0.5, A.h * s)))) continue;
    if (d < 400 && L.hostClear && L.hostClear(x, z, Math.min(rad, 4), A.h * s, 0)) continue;
    if (ZN.vistas.length && !m.spur) {
      const rm = room(x, z, y);
      if (A.h * s > rm) {
        if (rm / A.h < 0.6) continue;
        s = (rm * R.r(0.8, 1)) / A.h;
      }
    }
    if (d < 500 && crowded(x, z, rad * 0.7)) continue;
    const e = Math.max(3, A.stand * s);
    let gx = (H(x + e, z) - H(x - e, z)) / (2 * e),
      gz = (H(x, z + e) - H(x, z - e)) / (2 * e);
    const gl = Math.hypot(gx, gz);
    if (gl > (m.spur ? 3 : 1.7)) continue;
    if (tier === ONE) gx = gz = 0;
    if (gl > 1.1) {
      gx *= 1.1 / gl;
      gz *= 1.1 / gl;
    }
    const side = clamp(-(gx * sx + gz * sz) * 2.0 + (sat(UP[c]) - 0.5) * 1.0 - GUL[c] * 0.4, -1, 1);
    m.n++;
    out.push({
      x,
      y: y - 0.4 * s,
      z,
      a,
      s,
      rot: R() * TAU,
      tx: gx,
      tz: gz,
      seed: R(),
      tint: clamp(m.tone + (cl - 0.5) * 0.6 + R.g() * 0.1, 0, 1),
      girth: R.r(0.92, 1.15),
      side,
      far: 1,
      valley: 1,
      ...(V.canopy ? { _fd: m.band ? d : m.f.d, _rim: rim, _up: UP[c], _band: m.band ? 1 : 0, _g: GUL[c] } : {}),
    });
  }
  const nG = masses.filter((g) => g.n).length;
  let res = out;
  if (out.length > V.budget * (SW ? 1.4 : 1)) {
    const keep = (V.budget * (SW ? 1.4 : 1)) / out.length;
    res = out.filter((t, i) => hash2(i, 5, 9) < keep);
  }
  if (V.canopy && SW)
    for (const t of res)
      if (inSpurs(t) && !lib[t.a].one) {
        const [d, a] = polar(t.x, t.z),
          e = (t.y - ey) / d;
        const tn = sstep(-0.3, 0.3, lobe(a * 0.8 + 3, e * 0.8, d, 160) + 0.08 * t.side);
        const h = hash2(Math.floor(t.x * 3), Math.floor(t.z * 3), 171);
        t._sp = 1;
        t.tint = sat(tn * 0.85 + h * 0.15);
        t.s *= lerp(1.08, 0.96, tn) * lerp(0.94, 1.1, h);
        t.girth *= 1.45;
        t.y -= 1.0 * t.s;
      }
  let woodStats = null,
    closeOnly = null,
    peakAll = null;
  if (WOOD) {
    try {
      const old = res.filter((t, i) => keepW(t.x, t.z) > 0.2 + 0.6 * hash2(i, 9, 31));
      const whole = res.map((t) => ({ ...t }));
      const eyes = [
        [-2, 2.8, 12.7],
        [0, 0.8, 2.5],
      ];
      const closeIds = (opt.film || [])
        .filter((s) => /stalk|listen|catch/i.test(s.id || '') || s.cam?.fovY < 16)
        .map((s) => s.id);
      const swapW = closeIds.length && V.wood?.wideIn !== 0 ? wideWedge(keepW, V.wood?.keepTo, V.wood?.wideIn) : keepW;
      vkeepOld(false);
      const planted0 = plantForest({
        H,
        lib,
        sets,
        eyes,
        keep: swapW,
        O: V.wood || {},
        ok: (x, y, z, h, d) => {
          if (d > 700) return true;
          if (inBlock({ x, z }) || Math.hypot(x - 32, z + 172) < 40) return false;
          if (d < 400 && L.hostClear && L.hostClear(x, z, 2, h, 0)) return false;
          if (d < 500 && crowded(x, z, 2.5)) return false;
          return true;
        },
      });
      const planted = clearPeaks(planted0);
      woodStats = planted0.stats;
      let cs = 0,
        cn = 0;
      for (let i = 0; i < NR; i += 2)
        for (let j = 0; j < NA; j += 2) {
          const c = i * NA + j;
          if (FACE[c] < 0 || rows[i] > 2800 || HG[c] > 300) continue;
          const [x, z] = at(rows[i], angOf(j));
          const w = Math.max(0, EL[c] - HZ[c]);
          cs += w * forestCover(x, z, HG[c], SLP[c]);
          cn += w;
        }
      woodStats.cover = +(cs / Math.max(cn, 1e-9)).toFixed(2);
      woodStats.kept = old.length;
      vkeepOld(true);
      const Ly0 = readLayers(old, lib, F, V);
      const keptOld = shadeMass(old, lib, L, ex, ez, V, Ly0);
      if (swapW !== keepW) {
        for (const t of planted) if (keepW(t.x, t.z) > 0.5) t.only = 1;
        keptOld.forEach((t, i) => {
          if (keepW(t.x, t.z) > 0.5 && swapW(t.x, t.z) <= 0.2 + 0.6 * hash2(i, 9, 32)) t.only = 2;
        });
        closeOnly = closeIds;
      }
      vkeepOld(false);
      if (VKEEP.on) for (const t of keptOld) t.y += VKEEP.delta(t.x, t.z);
      const Ly2 = readLayers(planted, lib, F, { ...V, part: 0 });
      const fresh = shadeMass(planted, lib, L, ex, ez, V, Ly2);
      vkeepOld(true);
      const all0 = shadeMass(whole, lib, L, ex, ez, V, readLayers(whole, lib, F, V));
      vkeepOld(false);
      const onFace = (t) => pickPeak(t.x, t.z, t.y, 774);
      const face = all0.filter(onFace);
      for (const t of face) {
        t.peak = 1;
        if (closeOnly) t.only = 1;
      }
      if (closeOnly) for (const t of keptOld) if (onFace(t)) t.only = 2;
      peakAll = all0;
      woodStats.face = face.length;
      res = (closeOnly ? keptOld : keptOld.filter((t) => !onFace(t))).concat(fresh, face);
    } catch (e) {
      vkeepOld(false);
      console.warn('[rvalley] wood ' + (e.stack || e));
      woodStats = null;
    }
  }
  if (!woodStats && V.canopy) {
    const Ly = readLayers(res, lib, F, V);
    res = shadeMass(res, lib, L, ex, ez, V, Ly);
  }
  const ones = sets[ONE].C;
  const one = (x, y, z, h, seed, tint, wide = 1.15) => {
    const a = ones[Math.floor(seed * 997) % ones.length];
    res.push({
      x,
      y,
      z,
      a,
      s: h / lib[a].h,
      rot: seed * TAU * 7,
      tx: 0,
      tz: 0,
      seed,
      tint: 0.3 + 0.4 * tint,
      girth: wide,
      side: 0.2,
      lone: 1,
      far: 1,
      valley: 1,
    });
  };
  for (const t of swapped) one(t.x, t.y, t.z, lib[t.a].h * t.s * 0.8, t.seed, t.tint, 1.15);
  let nS = 0;
  if (V.scatter > 0 && !woodStats) {
    const Q = rng(977 + (opt.seed || 17)),
      spots = [];
    const shows = (d, a, y) => {
      for (let q = 8; q < d - 4; q *= 1.07) {
        const [x, z] = at(q, a);
        if ((H(x, z) - ey) / q > (y + 0.5 - ey) / d) return false;
      }
      return true;
    };
    const want = Math.round(6 * V.scatter);
    for (let k = 0; k < 400 && spots.length < want; k++) {
      const a = Q.r(-0.9, 0.6) * F.view,
        d = Q.r(70, 320);
      if (Math.abs(a) < 0.12 * F.view && d < 160) continue;
      if (spots.some((s) => Math.abs(s[0] - a) < 0.12)) continue;
      const [x, z] = at(d, a),
        y = H(x, z);
      if (F.outside(x, z) < 12 || F.glimpse(x, z) || cov(x, z)[0] > 0.5 || !shows(d, a, y)) continue;
      if (kept.some((t) => Math.hypot(t.x - x, t.z - z) < 10)) continue;
      const n = Q.i(2, 4),
        big = Q.r(3, 5) * (0.8 + d / 400),
        n0 = nS;
      for (let m = 0; m < n; m++) {
        const an = Q() * TAU,
          r = m ? Q.r(2, 4 + d * 0.03) : 0,
          X = x + Math.cos(an) * r * 1.5,
          Z = z + Math.sin(an) * r;
        const h = m ? big * Q.r(0.45, 0.9) : big,
          Y = H(X, Z);
        if (uc(X, Z, 0.4, h) || (L.hostClear && L.hostClear(X, Z, 0.5, h, 0))) continue;
        one(X, Y - 0.2, Z, h, Q(), Q(), 1.25);
        nS++;
      }
      if (nS > n0) spots.push([a, d]);
    }
  }
  let nc = 0,
    na = 0;
  for (const t of res) {
    const A = lib[t.a],
      d = Math.hypot(t.x - ex, t.z - ez);
    if (d > TIER_TO[2]) continue;
    const w = A.stems / (d / 500) ** 2;
    na += w;
    nc += A.kind === 'birch' ? 0 : w;
  }
  return {
    trees: res,
    drop,
    hunt: F.hunt,
    closeOnly,
    peakAll,
    paint: V.paint,
    stats: {
      wood: woodStats,
      n: res.length,
      all: out.length,
      dropped,
      swapped: swapped.length,
      scatter: nS,
      faces: nF,
      groves: nG,
      floor: Math.round(floor),
      peak: Math.round(peak),
      cap: isFinite(cap) ? Math.round(cap) : 0,
      band: Math.round(bandD),
      con: +(nc / Math.max(1, na)).toFixed(2),
    },
  };
}

const swap = (src, pairs) => {
  for (const [a, b] of pairs) {
    if (!src.includes(a)) throw new Error('valley shader: ' + a);
    src = src.replace(a, () => b);
  }
  return src;
};

const VALE_HOLD = 0.6;
const valleyBase = (src) =>
  swap(src, [
    ['let C = ipos(I, A.c.xyz);', 'let C = vpos(I, A.c.xyz);'],
    ['let W = C + off;', 'let W = C + off + vec3f(0.0, dot(off.xz, I.b.zw), 0.0);'],
    [
      'let lo = iinv(I, off - vec3f(I.b.z, 0.0, I.b.w) * off.y) / (I.a.w * vec3f(I.c.z, 1.0, I.c.z));',
      'let lo = iinv(I, off) / (I.a.w * vec3f(I.c.z, 1.0, I.c.z));',
    ],
    [
      'mix(U.b.w * (1.0 - I.e.w) * (1.0 + 0.3 * U.b.z) * U.e.y * mix(0.9, 1.1, smoothstep(120.0, 500.0, dist)), 1.0 + 0.5 * (U.e.y - 1.0), con) * Dr.fade * (1.0 - I.e.w)',
      'mix(U.b.w * (1.0 + 0.3 * U.b.z) * U.e.y * mix(1.0, 1.3, smoothstep(120.0, 500.0, dist)), (1.0 + 0.5 * (U.e.y - 1.0)) * mix(1.0, U.i.z * mix(1.0, 1.1, smoothstep(1000.0, 2200.0, dist)), smoothstep(-1.0, 0.5, lod)) * (1.0 - 0.2 * I.e.w), con) * Dr.fade',
    ],
    ['let cc = ipos(I, A.f.xyz);', 'let cc = vpos(I, A.f.xyz);'],
    ['let u = (W.y - I.a.y) / max(I.e.x, 1.0);', 'let u = (W.y - I.a.y - dot(off.xz, I.b.zw)) / max(I.e.x, 1.0);'],
    [
      'let tint = tintOf(I, con);',
      `let tint = mix(vec3f(0.8 + 0.4 * I.c.y), vec3f(0.7 + 0.6 * I.c.y) * mix(vec3f(1.0), vec3f(0.95, 0.97, 1.12), U.j.w), con);
  // the flank of each grove that faces the sun takes more of it
  let flank = 1.0 + U.j.x * I.e.z;
  let sideK = 0.68 + mix(0.25, 0.45, 1.0 - smoothstep(-1.0, 0.5, lod)) * q.x * dot(Rt, L);`,
    ],
    [
      'o.dl = vec4f(E * crownK(c, lam, 0.68, con) * tint * T,',
      'o.dl = vec4f(E * crownK(c, lam, sideK, con) * tint * T,',
    ],
    [
      '  return o;\n}\n@vertex fn vs(',
      `  // seen large through a long lens, trees keep the main wood's light and more of their own modelling
  let mag = 1.0 - smoothstep(-1.0, 0.5, lod);
  let magF = mag * (1.0 - 0.6 * smoothstep(300.0, 1200.0, dist));
  // far off, some of the wood's own tone holds through thick air
  let hold = mix(1.0, max(T, 0.45) / max(T, 0.05), ${VALE_HOLD.toFixed(2)} * smoothstep(700.0, 1800.0, dist));
  let airK = mix(1.0, (1.0 - min(T * hold, 1.0)) / max(1.0 - T, 0.05), step(1.001, hold));
  // trees standing alone on open snow keep to the tone of the wood behind them
  let lone = I.e.w;
  let wl = vec3f(0.3, 0.6, 0.1);
  let dlv = o.dl.rgb * mix(mix(U.j.y, U.i.x, con) * flank, 0.7, magF) * hold;
  let amv = o.am.rgb * mix(mix(U.j.z, U.i.y, con) * mix(1.0, flank, 0.4), 0.85, magF) * hold;
  let cool = vec3f(0.86, 1.0, 1.25);
  let calm = max(lone, 0.6 * magF * con);
  let aml = mix(amv, vec3f(dot(ambS * T, wl)) * cool * 2.2, lone);
  let dll = mix(vec3f(dot(dlv, wl)) * cool, dlv, 0.3);
  let dlc = dll * min(1.0, 1.2 * dot(aml, wl) / max(dot(dll, wl), 1e-4));
  o.dl = vec4f(mix(dlv * mix(vec3f(1.0), vec3f(1.12, 0.97, 0.9), con), dlc, calm), o.dl.w);
  o.am = vec4f(mix(aml, vec3f(dot(aml, wl)) * cool, max(0.5 * mag, 0.3) * con), o.am.w);
  o.vw = vec4f(o.vw.xyz, mix(o.vw.w, -1.0, lone));
  o.air = vec4f(mix(o.air.rgb, a1, lone) * clamp(airK, 0.5, 1.0) * mix(1.0, 0.9, smoothstep(250.0, 1200.0, dist) * (1.0 - mag)), o.air.w * hold);
  o.fr = vec4f(o.fr.rgb, mix(o.fr.w, max(o.fr.w, 0.8), mag * con));
  return o;
}
@vertex fn vs(`,
    ],
    [
      'fn impV(',
      'fn vpos(I: Inst, p: vec3f) -> vec3f { return irot(I, vec3f(p.x * I.c.z, p.y, p.z * I.c.z)) * I.a.w + I.a.xyz; }\nfn impV(',
    ],
    ['let lv = max(i.k.z + 0.25 * U.l.w, 0.0);', 'let lv = max(i.k.z + 0.15 * U.l.w, 0.0);'],
    [
      'col += i.air.rgb;',
      'if (i.vw.w < -0.5) { let vl = dot(col, vec3f(0.3, 0.6, 0.1)); let va = dot(i.am.rgb, vec3f(0.3, 0.6, 0.1)); col = vec3f(0.82, 1.0, 1.4) * clamp(vl, va * 0.09, va * 0.18) * mix(0.75, 1.25, tb.a); }\n  col += i.air.rgb;',
    ],
    [
      'let a = impAlpha(ta.a, i.k.y * grain);',
      'var a = impAlpha(ta.a, i.k.y * grain);\n  a = mix(a, smoothstep(mix(0.16, 0.12, i.am.w), mix(0.6, 0.8, i.am.w), a), min(1.0, U.i.w * mix(1.6, 1.0, i.am.w)) * smoothstep(-0.5, 1.0, i.k.z));',
    ],
  ]);
export const valleyShadow = (src) =>
  swap(src, [
    [
      'o.pos = shadowPass.viewProj * vec4f(ipos(I, lp), 1.0);',
      'let w0 = irot(I, vec3f(lp.x * I.c.z, lp.y, lp.z * I.c.z)) * I.a.w; o.pos = shadowPass.viewProj * vec4f(w0 + I.a.xyz + vec3f(0.0, dot(w0.xz, I.b.zw), 0.0), 1.0);',
    ],
  ]);

const CANOPY_WGSL = `const VC_SNOW: f32 = 0.0700;
const VC_SNOWSUN: f32 = 0.3000;
const VC_AIRNEAR: f32 = 0.5000;
const VC_AIRFAR: f32 = 1.1500;
const VC_MIST: f32 = 0.2500;
const VC_FOOT: f32 = 0.1000;
const VC_CREST: f32 = 0.8500;
const VC_SHADE: f32 = 1.0000;
const VC_CROWN: f32 = 0.5000;
const VC_LAY: f32 = 1.0000;
const VC_FILT: f32 = 1.7000;
const VC_BODY: f32 = 0.7000;
const VC_BODYFAR: f32 = 1.1000;
const VC_EDGE: f32 = 0.1500;
const VC_GLOW: f32 = 1.1200;
const VC_MSUN: f32 = 0.2400;
const VC_MSKY: f32 = 0.8400;
const VC_CALM: f32 = 0.6000;
const VC_EASE: f32 = 0.6000;
const VC_FOOTK: f32 = 1.0000;
const VC_VARY: f32 = 0.2500;
fn vkOn() -> f32 { return step(0.05, U.j.w); }
fn vkAir() -> f32 { return VC_LAY * U.j.w / 0.9; }
fn vkSnow() -> f32 { return min(U.j.w / 0.9, 1.5); }
fn vkShade() -> f32 { return VC_SHADE * min(U.j.w / 0.9, 1.5); }
fn vkCrown() -> f32 { return VC_CROWN * min(U.j.w / 0.9, 1.2); }
fn vkSun() -> f32 { return 1.0; }
fn vkAmb() -> f32 { return 1.0; }
fn vkEase() -> f32 { return 1.0; }
fn vkFoot() -> f32 { return 1.0; }
fn vkVary() -> f32 { return 1.0; }
// ---- canopy: conifer crowns in short staggered rows up a slope, resolved front to back per pixel
fn vcH(a: i32, b: i32, s: u32) -> vec3f {
  let h = hashU((bitcast<u32>(a) * 0x8da6b343u) ^ (bitcast<u32>(b) * 0xd8163841u) ^ s);
  return vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023.0;
}
// share of a pixel of width f centred at x that lies inside [-w, w]
fn vcCover(x: f32, w: f32, f: f32) -> f32 { return saturate((min(x + 0.5 * f, w) - max(x - 0.5 * f, -w)) / f); }

struct VcOut { sun: f32, sky: f32, snow: f32, a: f32, tone: f32, up: f32 };

// p: metres across and up, cross slope removed.  f: metres per pixel.  th: mean tree height
// ls: sun across (-1 left .. 1 right).  lf: sun toward the viewer.  bury: how enclosed the stand is
fn vcCanopy(p: vec2f, f: f32, th: f32, ls: f32, lf: f32, bury: f32, seed: u32) -> VcOut {
  var o = VcOut(0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  let ch = th * 0.7;                       // height of the part of a crown that shows above those in front
  let cw = th * 0.27;                       // half width of a crown
  let sp = cw * 1.7;                        // spacing across a row
  let dy = ch * 0.5;                        // climb from one row to the next
  let px = 2.0 * cw / f;
  let res = smoothstep(1.5, 5.0, px);
  let fine = smoothstep(6.0, 16.0, px);
  var rem = 1.0;
  if (res > 0.0) {
    let k0 = i32(floor((p.y - ch * 1.75) / dy)) + 1;
    let ph = f32(seed % 97u);
    for (var j = 0; j < 4; j++) {
      let k = k0 + j;
      let ro = vcH(k, 911, seed);
      let q = p.x / sp + ro.x;
      let c0 = i32(floor(q - 0.5));
      for (var m = 0; m < 2; m++) {
        let c = c0 + m;
        let r = vcH(c, k, seed);
        let cx = (f32(c) + 0.5 + (r.x - 0.5) * 0.7 - ro.x) * sp;
        let dx = p.x - cx;
        let wmax = cw * mix(0.75, 1.25, r.z);
        if (abs(dx) > wmax * 1.15 + f) { continue; }
        let r2 = fract(r.zxy * vec3f(7.13, 5.71, 3.37) + r.yzx);
        let g = (f32(k) + r2.z * 0.6) * dy;
        // clumps of like height
        let cl = 0.5 + 0.5 * sin(cx / (th * 0.8) + ph + f32(k) * 0.9);
        let h = ch * mix(0.75, 1.45, mix(r.y, cl, 0.4));
        let t = (p.y - g) / h;
        if (t > 1.0 + f / h || t < -0.1) { continue; }
        let tc = saturate(t);
        var bt = 0.5; var br = 0.5; var saw = 1.0;
        if (fine > 0.0) {
          // boughs: uneven steps down each flank
          let tq = tc * (5.0 + 4.0 * r2.x) + r.x * 5.0 + select(0.0, 17.3, dx > 0.0) + abs(dx) / wmax * 1.3;
          let bi = floor(tq); bt = tq - bi;
          let bh = vcH(c * 31 + i32(bi), k * 7 + 128, seed);
          br = bh.x;
          saw = mix(1.0, (0.78 + 0.36 * br) * (1.08 - 0.2 * bt), fine);
          bt = mix(0.5, bt, 0.4 + 0.6 * bh.y);
        }
        let w = wmax * pow(1.0 - tc, 0.8) * saw;
        let a = vcCover(dx, w, f) * saturate((1.0 - t) * h / f + 0.5) * smoothstep(-0.1, 0.25, t);
        if (a <= 0.002) { continue; }
        let n = clamp(dx / max(w, f), -1.0, 1.0);
        // sun on the flank turned to it; crowns in front shade the lower part
        let open = smoothstep(mix(0.0, 0.3, bury), mix(0.7, 0.95, bury), tc);
        let flank = saturate(0.5 + 0.45 * n * ls + 0.3 * lf);
        var sun = (0.12 + flank * flank * 1.05) * mix(0.4, 1.0, open);
        sun *= mix(1.0, 0.82 + 0.28 * bt + 0.18 * (br - 0.5), fine);
        var sky = mix(0.66, 1.1, tc) * (0.95 + 0.1 * abs(n));
        sky *= mix(1.0, 0.92 + 0.16 * bt, fine);
        // snow lies on the upper faces of the boughs, more on some crowns than others
        let band = smoothstep(0.4, 0.9, bt) * (0.5 + br) * (0.7 + 0.6 * abs(n));
        let snow = mix(0.7, 1.3, r2.y) * mix(0.55, 1.3, smoothstep(0.2, 0.9, tc)) * mix(1.0, 0.6 + 0.9 * band, fine);
        let wgt = a * rem;
        o.sun += sun * wgt; o.sky += sky * wgt; o.snow += snow * wgt; o.tone += r.z * wgt; o.up += tc * wgt;
        rem *= 1.0 - a;
      }
      if (rem < 0.03) { break; }
    }
  }
  o.a = 1.0 - rem;
  // gaps between crowns look into the shaded depth of the stand
  o.sun += 0.14 * rem; o.sky += 0.68 * rem; o.snow += 0.5 * rem; o.tone += 0.5 * rem; o.up += 0.3 * rem;
  // crowns too small to resolve settle toward the mean of the canopy, so they hold still in motion
  let calm = 1.0 - VC_CALM * res;
  o.sun = mix(o.sun, VC_MSUN, calm); o.sky = mix(o.sky, VC_MSKY, calm); o.snow = mix(o.snow, 0.9, calm); o.tone = mix(o.tone, 0.5, calm);
  o.a = mix(o.a, 0.85, 1.0 - res);
  return o;
}
// ---- per-body values packed by shadeMass()
fn vcUn3(v: f32) -> vec3f { let q = u32(v) - 2u; return vec3f(f32(q & 255u) / 255.0, f32((q >> 8u) & 255u) / 255.0, f32((q >> 16u) & 127u) / 127.0); }
struct VcI { on: f32, seed: u32, tier: f32, card: f32, depth: f32, tint: f32, fill: f32, up: f32, side: f32, bury: f32, back: f32, s0: f32, s1: f32, side0: f32, sp: f32, spT: f32 };
fn vcRead(I: Inst) -> VcI {
  var X: VcI;
  if (I.c.x < 1.5) { return X; }
  let q = u32(I.c.x) - 2u;
  X.on = 1.0; X.seed = q & 255u; X.tier = f32((q >> 8u) & 7u); X.card = f32((q >> 11u) & 1u); X.depth = f32((q >> 12u) & 255u) / 255.0;
  let a = vcUn3(I.c.y); X.tint = a.x; X.fill = a.y; X.up = a.z;
  if (X.tier > 6.5) { X.sp = 1.0; X.spT = a.y; X.fill = 0.0; X.tint = 0.5; X.tier = 3.0; }
  let b = vcUn3(I.e.z); X.side = b.x * 2.0 - 1.0; X.bury = b.y; X.back = b.z;
  let c = vcUn3(I.e.w); X.s0 = c.x; X.s1 = c.y; X.side0 = c.z * 2.0 - 1.0;
  return X;
}

// Metres across and up on the body's card, cross slope removed, and the card's axes.
fn vcAxes(I: Inst) -> vec3f { let to = I.a.xyz - frame.camPos.xyz; return normalize(vec3f(to.x, 0.0, to.z) + vec3f(1e-5, 0.0, 0.0)); }
fn vcUV(I: Inst, W: vec3f) -> vec2f {
  let F = vcAxes(I); let Rt = vec3f(-F.z, 0.0, F.x);
  let d = W - I.a.xyz;
  return vec2f(dot(d, Rt), d.y - dot(d.xz, I.b.zw));
}
// Foot of a body seen large through a long lens: each tree meets the snow at its own height and thins into it.
fn vcFoot(p: vec2f, th: f32, seed: f32) -> f32 {
  let q = vec2f(p.x / (th * 0.3) + seed * 0.37, seed * 0.11);
  let lift = th * (0.02 + 0.16 * vnoise(q) + 0.05 * vnoise(q * 3.1 + 7.0));
  return smoothstep(lift - th * 0.08, lift + th * 0.16, p.y);
}
`;
export const valleyShader = (src) =>
  swap(valleyBase(src), [
    [
      `  @location(7) vel: vec2f,
};`,
      `  @location(7) vel: vec2f,
  @location(8) vc: vec4f,                      // metres across and up the body, metres per pixel, strength of the crowns
  @location(9) @interpolate(flat) vg: vec4f,   // tree height, sun across, sun toward eye, seed
  @location(10) @interpolate(flat) vm: vec4f,  // sun let through low and high, snow load, bury
  @location(11) @interpolate(flat) vs1: vec4f, // light on snow from the sun, sky hidden low in the mass
  @location(12) @interpolate(flat) vs2: vec4f, // light on snow from the sky, strength of the whole
  @location(13) @interpolate(flat) vn: vec4f,  // near wood behind the long-lens shots: form, foot, own tone, seed
};`,
    ],
    [
      `fn impV(vi: u32, ii: u32, lit: bool) -> IO {
  var o: IO; let Dr = draws[ii]; let I = insts[Dr.i]; let A = archs[u32(I.c.w)];`,
      `${CANOPY_WGSL}fn impV(vi: u32, ii: u32, lit: bool) -> IO {
  var o: IO; let Dr = draws[ii]; var I = insts[Dr.i]; let A = archs[u32(I.c.w)];
  let X = vcRead(I);
  let von = X.on * vkOn();
  if (X.on > 0.5) { I.c.x = f32(X.seed) / 255.0; I.c.y = X.tint; I.e.z = mix(X.side0, X.side, 0.7 * von); I.e.w = 0.0; }`,
    ],
    [
      `  o.fr = vec4f(o.fr.rgb, mix(o.fr.w, max(o.fr.w, 0.8), mag * con));
  return o;`,
      `  o.fr = vec4f(o.fr.rgb, mix(o.fr.w, max(o.fr.w, 0.8), mag * con));
  if (von > 0.5) {
    // ---- near groups behind the long-lens wood shots: less of the darkening, so each tree keeps its form
    let nearN = X.fill;
    let easeN = saturate(nearN * VC_EASE * vkEase());
    let ownN = hashUf(X.seed * 7919u + 17u);
    // ---- air between the layers of wood: clearer near and on each crest, fuller far and in the gap behind a nearer crest
    let T0 = clamp(o.air.w, 0.03, 0.999);
    // the colour of the air alone, without the sheen that rides with it
    let airC = a1 / max(1.0 - T, 0.02) * mix(1.0, 0.9, smoothstep(250.0, 1200.0, dist) * (1.0 - mag));
    let sheen = max(o.air.rgb - airC * (1.0 - T0), vec3f(0.0));
    let od0 = -log(T0);
    let stp = smoothstep(0.45, 0.95, X.depth);
    let ka = vkAir() * (1.0 - easeN);
    let top = smoothstep(0.15, 0.75, X.up);
    let crestK = mix(1.15, VC_CREST, top);
    let mistK = (VC_MIST * X.back + VC_FOOT * (1.0 - top)) * mix(0.3, 1.0, stp);
    // added air never runs far past what the land around carries
    let odS = -log(clamp(T, 0.03, 0.999));
    let od1 = clamp(od0 * max(1.0 + ka * (mix(VC_AIRNEAR, VC_AIRFAR, stp) * crestK - 1.0), 0.2) + ka * mistK * (1.0 - smoothstep(0.5, 1.0, odS)), 0.0, max(od0, min(od0 * 1.5 + 0.1, odS * 1.15 + 0.05)));
    let T1 = exp(-od1 * mix(1.0, mix(0.7, 0.9, X.spT), X.sp));
    let gT = T1 / T0;
    let bodyK = max(1.0 + ka * (mix(VC_BODY, VC_BODYFAR, stp) * mix(1.1, 0.85, top) - 1.0), 0.3);
    let glowK = max(1.0 + ka * ((mix(0.97, VC_GLOW, stp) + 0.06 * X.back) - 1.0) * vkAmb() * (1.0 - smoothstep(0.6, 1.1, odS)), 0.5);
    o.air = vec4f(airC * (1.0 - T1) * glowK * mix(vec3f(1.0), mix(vec3f(0.72, 0.8, 0.78), vec3f(1.02, 1.0, 0.97), X.spT), X.sp) + sheen * gT, T1);
    o.fr = vec4f(o.fr.rgb * gT, o.fr.w);
    let varyN = 1.0 + (ownN * 2.0 - 1.0) * VC_VARY * vkVary() * nearN * con;
    let spG = mix(vec3f(1.0), mix(vec3f(0.55, 0.75, 0.58), vec3f(1.3, 1.22, 1.05), X.spT), X.sp);
    o.dl = vec4f(o.dl.rgb * gT * bodyK * vkSun() * varyN * spG, o.dl.w);
    o.am = vec4f(o.am.rgb * gT * bodyK * varyN * spG, o.am.w);

    let ks = saturate(vkShade()) * (1.0 - 0.8 * easeN);
    let load = VC_SNOW * vkSnow() * mix(0.7, 1.3, vnoise(I.a.xz / 180.0)) * mix(0.8, 1.2, X.depth) * con * mix(1.0, mix(0.5, 1.3, X.spT), X.sp);
    let skyA = ambS / max(U.a.z, 0.5);
    let F = vcAxes(I); let R2 = vec3f(-F.z, 0.0, F.x);
    let Lh = normalize(vec3f(L.x, 0.0, L.z));
    let kc = vkCrown() * X.card * con * mix(1.0, 0.6, mag) * (1.0 - 0.5 * easeN);
    o.vc = vec4f(vcUV(I, W), max(pxW, 1e-3), kc);
    o.vg = vec4f(12.75 * I.a.w, dot(Lh, R2), -dot(Lh, F), f32(X.seed + (Dr.i % 4096u) * 256u));
    o.vm = vec4f(mix(1.0, X.s0, ks), mix(1.0, X.s1, ks), load, X.bury * ks);
    o.vs1 = vec4f(flSunColor() * tWarm() * (VC_SNOWSUN / PI) * 0.85 * T1, 0.4 * ks * X.bury * con);
    o.vs2 = vec4f(skyA * vec3f(0.85, 0.87, 0.9) * T1, con);
    o.vn = vec4f(max(nearN * min(vkVary(), 1.5), X.sp * 0.6), saturate(nearN * VC_FOOTK * vkFoot()), ownN, f32(X.seed));
  }
  return o;`,
    ],
    [
      `if (i.vw.w < -0.5) {`,
      `var vcA = 1.0;
  if (i.vs2.w > 0.5) {
    let hgt = saturate(i.vc.y / (i.vg.x * 1.2));
    let thru = mix(i.vm.x, i.vm.y, smoothstep(0.1, 0.9, hgt));
    let hid = 1.0 - i.vs1.w * (1.0 - hgt * hgt);
    var sn = i.vm.z * mix(0.4, 1.4, tb.a);
    var sky = occ * hid; var sun = vis * thru;
    if (i.vc.w > 0.0) {
      let C = vcCanopy(i.vc.xy, i.vc.z * VC_FILT, i.vg.x, i.vg.y, i.vg.z, i.vm.w, u32(i.vg.w));
      let kc = saturate(i.vc.w);
      // the crowns' own light, carried at the level of the baked body
      let sunC = i.dl.w * thru * (0.15 + C.sun * (0.572 / VC_MSUN)) * mix(0.8, 1.2, sv2);
      let skyC = mix(0.9, C.sky * (0.8925 / VC_MSKY), 0.8) * mix(0.88, 1.12, tb.a) * hid;
      sun = mix(sun, sunC, kc); sky = mix(sky, skyC, kc);
      sn = mix(sn, i.vm.z * C.snow, kc);
      vcA = mix(1.0, mix(0.55, 1.5, C.a), kc * VC_EDGE);
      let tone = mix(1.0, 0.95 + 0.1 * C.tone, kc);
      col = (alb * i.dl.rgb * sun * mix(1.0, 0.4, smoothstep(0.16, 0.4, alb.g)) + am * (sky / max(occ, 1e-3))) * tone;
    } else {
      col = alb * i.dl.rgb * sun * mix(1.0, 0.4, smoothstep(0.16, 0.4, alb.g)) + am * hid;
    }
    col = mix(col, i.vs1.rgb * sun + i.vs2.rgb * sky, saturate(sn));
    if (i.vn.x + i.vn.y > 0.0) {
      // tops take more sky than the skirts; the foot thins into the snow
      col *= mix(1.0, mix(0.82, 1.25, smoothstep(0.1, 0.9, hgt)) * mix(0.9, 1.12, tb.a), saturate(i.vn.x));
      vcA *= mix(1.0, vcFoot(i.vc.xy, i.vg.x, i.vn.w), i.vn.y);
    }
  }
  if (i.vw.w < -0.5) {`,
    ],
    [`var a = impAlpha(ta.a, i.k.y * grain);`, `var a = impAlpha(ta.a, i.k.y * grain * vcA);`],
    [`mix(vec3f(1.0), vec3f(0.95, 0.97, 1.12), U.j.w)`, `mix(vec3f(1.0), vec3f(0.95, 0.97, 1.12), 0.9)`],
  ]);
