//
//
//
//
//
//
import * as FILM from '../../shots.js';
import { wildSite, seamDist } from './chasm-wild-site.js';
import { clamp, sat, mix, ss, ih, vn, fbm } from './snoise.js';
import { camera } from './vista.js';
import { crownOut } from './grow.js';
import { treeSeat, hasSeams } from './seams.js';
import { LIBRARY } from './trees/grove/library.js';
import { SHEETS } from './chasm-wild-paint.js';

const SPI = { larch: 0, fir: 1, spruce: 2, pine: 3 };
const hash1 = (i) => {
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
  return ((i ^ (i >>> 16)) >>> 0) / 4294967296;
};
const swell = (x, z) => 0.6 * Math.sin(x * 0.11 + z * 0.07 + 1.3) + 0.4 * Math.sin(x * -0.05 + z * 0.13 + 4.1);
//
const jit = (t, h) =>
  h > 6 &&
  !(t.hero || t.framing || t.seat || t.ruler) &&
  SPI[t.species] !== undefined &&
  t.form !== 'snag' &&
  t.form !== 'dead'
    ? 1 + 1.25 * (-0.12 + 0.26 * hash1((t.id | 0) + 12) + 0.08 * swell(t.x, t.z))
    : 1;
const drawn = (t) => t.height * jit(t, t.height);
//
const qz = (v, lo, step, n) => Math.max(0, Math.min(n - 1, Math.round((v - lo) / step)));
const pack = (gain, fade, calm, wide, taper, bare, air) =>
  (qz(gain, 0.4, 0.02, 64) |
    (qz(fade, 0, 0.05, 16) << 6) |
    (qz(calm, 0, 1 / 7, 8) << 10) |
    (qz(taper, 0, 1 / 3, 4) << 13) |
    (qz(bare, 0, 1, 4) << 15) |
    (qz(air, 0, 1 / 3, 4) << 17) |
    (qz(wide, 0.6, 0.025, 32) << 19)) +
  16777216;

//
const HABIT = {
  fir: {
    slim: ['mid/column', 'stand/needle', 'open/taper', 'stand/pole', 'mid/steps'],
    odd: ['mid/bitten', 'stand/arm', 'open/steps', 'mid/lean', 'old/regrown'],
    old: ['old/regrown', 'open/steps', 'stand/arm'],
    hurt: ['hurt/stag', 'hurt/snap', 'old/storey'],
    chunky: ['open/broad', 'mid/full', 'stand/stout', 'mid/stout', 'old/elder'],
    full: ['mid/full', 'open/taper', 'mid/column', 'open/broad', 'mid/steps'],
    lead: ['ruler/spire', 'ruler/tower'],
  },
  spruce: {
    slim: ['mid/spire', 'open/taper', 'stand/column', 'stand/pole', 'mid/comb'],
    odd: ['mid/bitten', 'mid/arm', 'mid/droop', 'mid/lean', 'old/regrown'],
    old: ['old/regrown', 'open/droop', 'mid/arm'],
    hurt: ['hurt/stag', 'stand/storey'],
    chunky: ['open/broad', 'mid/full', 'stand/stout', 'old/elder'],
    full: ['mid/full', 'open/taper', 'mid/spire', 'open/broad', 'mid/comb'],
    lead: ['ruler/spire', 'ruler/tower'],
  },
  larch: {
    slim: ['open/spire', 'mid/slim', 'stand/pole', 'mid/grove'],
    odd: ['mid/airy', 'mid/ragged', 'mid/weeping', 'open/weeping', 'open/swept', 'mid/lean'],
    old: ['old/worn', 'open/weeping'],
    hurt: ['hurt/stag', 'old/gaunt'],
    chunky: ['open/meadow', 'mid/full', 'stand/wide', 'old/elder'],
  },
};
const SNAGS = ['snag/whole', 'snag/snap', 'snag/worn', 'snag/fork'];

//
const plumeAt = (L, W, t, age) => {
  const p = L.trackAt(clamp(L.trainFrontS(Math.max(0, t - age)) - 4, -300, 280), 0, 4.5);
  return [p[0] + W[0] * age * 0.6, p[1] + 32 * (1 - Math.exp(-age / 9)), p[2] + W[2] * age * 0.6, 2.5 + 1.3 * age];
};

export function chasmCompose(ctx, trees, hold) {
  if (!(+(ctx.param?.('cw.compose', 1) ?? 1) > 0)) return null;
  const keep = trees.slice(),
    undo = [];
  try {
    return compose(ctx, trees, hold, undo);
  } catch (e) {
    console.warn('chasm compose:', e?.stack || e);
    for (const [t, o] of undo) {
      for (const k in t) if (!(k in o)) delete t[k];
      Object.assign(t, o);
    }
    trees.length = 0;
    for (const t of keep) trees.push(t);
    return { error: String(e) };
  }
}

//
const CL = {};
function cell(x, z, s, seed, o = CL) {
  const wx = (x + 0.4 * s * vn(x / s, z / s, seed)) / s,
    wz = (z + 0.4 * s * vn(x / s + 5, z / s, seed + 1)) / s,
    ci = Math.floor(wx),
    cj = Math.floor(wz);
  let b1 = 9,
    b2 = 9,
    bi = 0,
    bj = 0,
    ex0 = 0,
    ez0 = 0;
  for (let j = cj - 1; j <= cj + 1; j++)
    for (let i = ci - 1; i <= ci + 1; i++) {
      const ex = i + 0.12 + 0.76 * ih(i, j, seed + 2) - wx,
        ez = j + 0.12 + 0.76 * ih(i, j, seed + 3) - wz,
        d = ex * ex + ez * ez;
      if (d < b1) {
        b2 = b1;
        b1 = d;
        bi = i;
        bj = j;
        ex0 = ex;
        ez0 = ez;
      } else if (d < b2) b2 = d;
    }
  o.a = ih(bi, bj, seed + 4);
  o.b = ih(bi, bj, seed + 5);
  o.c = ih(bi, bj, seed + 6);
  o.core = sat((Math.sqrt(b2) - Math.sqrt(b1)) * 1.8);
  o.d = Math.sqrt(b1);
  o.ox = ex0 * s;
  o.oz = ez0 * s;
  o.id = 3000000 + (bi + 1000) * 2000 + bj + 1000;
  return o;
}

const GW = 128,
  GH = 72,
  ASP = 16 / 9;

function compose(ctx, trees, hold, undo) {
  const S = wildSite(ctx);
  if (!S) return null;
  const t0 = performance.now(),
    P = (k, d) => +(ctx.param?.(k, d) ?? d),
    T = ctx.terrain,
    L = ctx.layout,
    C = S.C,
    Q = ctx.forest?.valley || hold?.Q;
  const K = {
    vary: P('cw.vary', 1),
    dark: P('cw.dark', 0.6),
    slim: P('cw.slim', 1),
    gold: P('cw.drift', 0.3),
    thin: P('cw.thin', 1),
    paint: P('cw.paint', 1),
    fill: P('cw.fill', 1),
    calm: P('cw.calm', 1),
    dead: P('cw.dead', 1),
    rock: P('cw.rock', 0.6),
    frame: P('cw.frame', 1),
    shape: P('cw.shape', 0),
  };
  //
  const RK = { cut: 0.5, lo: 9, span: 6, rest: 0.6, tal: 0.4 };
  const st = {
    seen: 0,
    early: 0,
    cut: 0,
    lowered: 0,
    thinned: 0,
    rock: 0,
    toFir: 0,
    toLarch: 0,
    snag: 0,
    hurt: 0,
    band: 0,
    added: 0,
    frame: 0,
    far: 0,
    farFir: 0,
    sheets: 0,
  };
  const [ox, oy, oz] = S.o,
    at = (s, l, u) => S.at(clamp(s, -300, 280), l, u);
  const mouth = (ctx.works?.portals || []).find((p) => p.dir > 0 && Number.isFinite(p.mouth))?.mouth ?? C.s1 + 35;
  let W = [1.18, 0, 2.76];
  try {
    const m = L.makeWind?.(L.WIND)?.mean;
    if (m) W = Array.from(m);
  } catch {}
  //
  const REACH = 1150,
    GC = 10,
    GN = 240,
    GX = ox - 1000,
    GZ = oz - 1500,
    G = new Float32Array(GN * GN).fill(NaN);
  const gcell = (i, j) => {
    const k = j * GN + i;
    let v = G[k];
    if (v !== v) v = G[k] = S.H(GX + (i + 0.5) * GC, GZ + (j + 0.5) * GC);
    return v;
  };
  const gAt = (x, z) => {
    if (S.F.inside(x, z)) return S.F.at(x, z);
    const i = ((x - GX) / GC) | 0,
      j = ((z - GZ) / GC) | 0;
    return i >= 0 && j >= 0 && i < GN && j < GN ? gcell(i, j) : T.heightAt(x, z);
  };
  const hidden = (p, x, y, z, slack = 3) => {
    const dx = x - p[0],
      dy = y - p[1],
      dz = z - p[2],
      l = Math.hypot(dx, dz);
    for (let s = 8; s < l - 10; s += 5 + s * 0.05) {
      const u = s / l;
      if (gAt(p[0] + dx * u, p[2] + dz * u) > p[1] + slack + dy * u) return true;
    }
    return false;
  };
  const rayOf = (c, u, v) => {
    const a = (u * 2 - 1) * c.tw,
      b = (1 - v * 2) * c.th,
      d = [0, 1, 2].map((i) => c.f[i] + c.r[i] * a + c.u[i] * b),
      l = Math.hypot(...d);
    return d.map((e) => e / l);
  };
  const hit = (c, u, v, max = 1600) => {
    const d = rayOf(c, u, v);
    for (let s = 6; s < max; s += 2 + s * 0.02) {
      const x = c.p[0] + d[0] * s,
        y = c.p[1] + d[1] * s,
        z = c.p[2] + d[2] * s;
      if (y < gAt(x, z)) return [x, gAt(x, z), z];
    }
    return null;
  };
  //
  const pr = { x: 0, y: 0, w: 0 };
  const proj = (c, x, y, z) => {
    const a = x - c.p[0],
      b = y - c.p[1],
      d = z - c.p[2],
      w = a * c.f[0] + b * c.f[1] + d * c.f[2];
    if (w < 2) return null;
    pr.x = (a * c.r[0] + d * c.r[2]) / w / c.tw;
    pr.y = (a * c.u[0] + b * c.u[1] + d * c.u[2]) / w / c.th;
    pr.w = w;
    return pr;
  };
  const inF = (c, x, y, z, m = 1.05) => {
    const q = proj(c, x, y, z);
    return q && Math.abs(q.x) < m && Math.abs(q.y) < m;
  };
  const yFor = (c, x, z, v) => {
    const dx = x - c.p[0],
      dz = z - c.p[2],
      w0 = dx * c.f[0] + dz * c.f[2],
      u0 = dx * c.u[0] + dz * c.u[2],
      k = v * c.th,
      den = c.u[1] - k * c.f[1];
    return den < 0.05 ? 1e4 : c.p[1] + (k * w0 - u0) / den;
  };
  //
  const mk = (t, sh) => {
    const k = FILM.filmCamera(t);
    if (!k?.position || !k.target) return null;
    const c = camera({ t, p: Array.from(k.position), q: Array.from(k.target), fov: k.fovY || sh.fov || 40 });
    c.sh = sh;
    c.fs = L.trainFrontS(t);
    return c;
  };
  const early = [],
    shots = [];
  for (const sh of FILM.FILM_SHOTS || []) {
    if (!(sh.t1 > sh.t0)) continue;
    if (sh.t0 < 15.9) {
      const e = Math.min(sh.t1, 16),
        n = Math.ceil((e - sh.t0) / 0.6);
      for (let k = 0; k <= n; k++) {
        const c = mk(mix(sh.t0 + 0.03, e - 0.03, k / n), sh);
        if (c) early.push(c);
      }
      continue;
    }
    const len = sh.t1 - sh.t0,
      n = clamp(Math.round(len / 1.3), 3, 6),
      eyes = [];
    for (let k = 0; k < n; k++) {
      const c = mk(mix(sh.t0 + 0.1, sh.t1 - 0.1, k / (n - 1)), sh);
      if (c) eyes.push(c);
    }
    if (!eyes.length) continue;
    const m = eyes[n >> 1] || eyes[0],
      tp = L.trackPos(m.fs - 10),
      dist = Math.hypot(tp[0] - m.p[0], tp[1] - m.p[1], tp[2] - m.p[2]);
    const wide = !!sh.open || sh.tags?.distance === 'wide' || dist > 130;
    shots.push({ sh, eyes, wide, len, dist });
    for (const c of eyes) {
      c.wide = wide;
      c.wt = len / eyes.length;
      c.bw = len > 5 ? 1 : 0.7;
    }
  }
  const eyes = shots.flatMap((s) => s.eyes);
  if (!eyes.length) return null;
  const wides = eyes.filter((c) => c.wide);
  //
  const earlyMemo = new Map();
  const earlyPx = (x, y, z, h) => {
    const k = (Math.floor(x / 12) + 4096) * 8192 + Math.floor(z / 12) + 4096;
    let v = earlyMemo.get(k);
    if (v === undefined) {
      v = 0;
      const cx = Math.floor(x / 12) * 12 + 6,
        cz = Math.floor(z / 12) * 12 + 6,
        g = gAt(cx, cz);
      for (const c of early) {
        const q = proj(c, cx, g + 14, cz);
        if (!q || Math.abs(q.x) > 1.12 || Math.abs(q.y) > 1.2) continue;
        const s = (22 * 540) / c.th / q.w;
        if (s > v && !hidden(c.p, cx, g + 26, cz, 5)) v = s;
      }
      earlyMemo.set(k, v);
    }
    return (v * h) / 22;
  };
  //
  const farLand = (x, y, z) => (T.farClaim?.(x, z) || 0) > 0.2 || y - S.riverY(z) > 260;
  const mineAt = (x, z) => seamDist(x, z) > 1 && Math.hypot(x - ox, z - oz) < REACH;
  //
  const DC = 8,
    DN = 300,
    DX = ox - 1200,
    DZ = oz - 1200,
    den = new Float32Array(DN * DN),
    gold = new Float32Array(DN * DN),
    hsum = new Float32Array(DN * DN);
  const di = (x, z) => {
    const i = ((x - DX) / DC) | 0,
      j = ((z - DZ) / DC) | 0;
    return i < 0 || j < 0 || i >= DN || j >= DN ? -1 : j * DN + i;
  };
  const list = [],
    fars = [];
  for (const t of trees) {
    if (!(t.height > 0)) continue;
    const k = di(t.x, t.z);
    if (k < 0) continue;
    const w = t.skip ? 1.6 : t.height < 8 ? 0.5 : 1;
    den[k] += w;
    hsum[k] += w * t.height;
    if (t.species === 'larch') gold[k] += w;
    if (!mineAt(t.x, t.z) || t.hero || t.framing || t.sheds || t.scrub || t.species === 'log') continue;
    if (t.skip) {
      if (SPI[t.species] !== undefined) fars.push(t);
    } else if (t.dress && !t.ruler && !t.wall) list.push(t);
  }
  const box = (A, x, z, r) => {
    const i = ((x - DX) / DC) | 0,
      j = ((z - DZ) / DC) | 0;
    let s = 0;
    for (let b = Math.max(0, j - r); b <= Math.min(DN - 1, j + r); b++)
      for (let a = Math.max(0, i - r); a <= Math.min(DN - 1, i + r); a++) s += A[b * DN + a];
    return s;
  };
  //
  const ci = (x) => clamp(Math.floor((x * 0.5 + 0.5) * GW), 0, GW - 1),
    cj = (y) => clamp(Math.floor((0.5 - y * 0.5) * GH), 0, GH - 1);
  const disc = (c, x, y, z, r, fn, minR = 0.6) => {
    const q = proj(c, x, y, z);
    if (!q) return;
    const ry = Math.max(r / q.w / c.th, (minR * 2) / GH),
      rx = ry / ASP;
    if (Math.abs(q.x) > 1 + rx || Math.abs(q.y) > 1 + ry) return;
    const i0 = ci(q.x - rx),
      i1 = ci(q.x + rx),
      j0 = cj(q.y + ry),
      j1 = cj(q.y - ry),
      qx = q.x,
      qy = q.y,
      w = q.w;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const ex = (((i + 0.5) / GW) * 2 - 1 - qx) / rx,
          ey = (1 - ((j + 0.5) / GH) * 2 - qy) / ry,
          d = ex * ex + ey * ey;
        if (d < 1.3) fn(j * GW + i, w, d);
      }
  };
  //
  const goals = [];
  for (const f of S.falls)
    for (const u of [0.1, 0.5, 0.9])
      for (const o of [-0.8, 0, 0.8])
        goals.push([
          mix(f.lip[0], f.foot[0], u) + o * f.halfWidth,
          mix(f.lip[1], f.foot[1], u) + 2,
          mix(f.lip[2], f.foot[2], u),
          5,
          4,
          0,
        ]);
  for (let z = oz - 30; z <= oz + 320; z += 10)
    for (const o of [-0.6, 0, 0.6]) goals.push([S.riverX(z) + o * S.riverHalf(z), S.riverY(z) + 3, z, 5, 10, 0]);
  //
  for (let z = oz - 220; z > oz - 1000; z -= 12 + (oz - z) * 0.02) {
    const hw = S.riverHalf(z),
      far = oz - z;
    for (const o of [-0.4, 0.4])
      goals.push([S.riverX(z) + o * hw, S.riverY(z) + 4 + far * 0.006, z, Math.max(7, hw * 0.7), 20 + far * 0.05, 1]);
  }
  //
  if (S.flow)
    for (let i = 0; i < S.flow.length; i += 2) {
      const p = S.flow[i];
      if (S.track(p[0], p[2]).lat > 8) goals.push([p[0], (S.creek ? p[1] : gAt(p[0], p[2])) + 3, p[2], 6, 6, 0]);
    }
  //
  for (let s = C.s0; s <= mouth; s += 6) {
    const p = at(s, 0, 2);
    goals.push([p[0], p[1], p[2], 5, 8, 2]);
    if (s > C.span[1]) {
      const g = gAt(p[0], p[2]);
      if (p[1] - g > 10) goals.push([p[0], mix(g, p[1], 0.55), p[2], 5, 10, 2]);
    }
  }
  {
    const p = at(mouth, 0, 5);
    goals.push([p[0], p[1], p[2], 10, 6, 2]);
  }
  //
  for (let s = mouth - 50; s <= mouth + 4; s += 5)
    for (const l of [0, 8, 16]) {
      const p = at(s, l, 0),
        g = gAt(p[0], p[2]);
      goals.push([p[0], Math.max(g + 4, p[1] - l * 0.8) + 2, p[2], 7, 6, 3]);
    }
  for (const c of eyes) {
    c.lim = new Float32Array(GW * GH);
    c.soft = new Float32Array(GW * GH);
    c.band = new Float32Array(GW * GH);
    c.bd = new Float32Array(GW * GH).fill(1e9);
    c.front = new Float32Array(GW * GH).fill(1e9);
    const put = (give) => (k, w) => {
      if (w - give > c.lim[k]) c.lim[k] = w - give;
    };
    //
    for (let b = -4; b <= 116; b += 5) {
      const p = at(c.fs - b, 0, 2.5);
      disc(c, p[0], p[1], p[2], 4.5, put(4));
    }
    for (let a = 0; a <= 5; a += 1) {
      const p = plumeAt(L, W, c.t, a);
      disc(c, p[0], p[1], p[2], p[3] * 0.7, put(6));
    }
    if (c.wide)
      for (const g of goals) {
        if (!inF(c, g[0], g[1], g[2])) continue;
        if (hidden(c.p, g[0], g[1] + 2, g[2], g[5] === 1 || g[5] === 3 ? 8 : 4)) continue;
        if (g[5] === 3) {
          if (c.sh === shots[shots.length - 1].sh && c.t > c.sh.t0 + 2) disc(c, g[0], g[1], g[2], g[3], put(g[4]));
        } else if (g[5] === 1)
          disc(c, g[0], g[1], g[2], g[3], (k, w) => {
            if (w - g[4] > c.soft[k]) c.soft[k] = w - g[4];
          });
        else disc(c, g[0], g[1], g[2], g[3], put(g[4]));
      }
    //
    const bandPut = (a) => (k, w, d) => {
      const v = a * (1 - ss(0.35, 1.3, d));
      if (v > c.band[k]) c.band[k] = v;
      if (w < c.bd[k]) c.bd[k] = w;
    };
    for (let a = 0; a <= 13; a += 0.75) {
      const p = plumeAt(L, W, c.t, a);
      disc(c, p[0], p[1] + 1, p[2], p[3] * 0.8 + 3, bandPut(a < 10 ? 1 : mix(1, 0.6, (a - 10) / 3)), 2);
    }
    for (let b = 8; b <= 16; b += 8) {
      const p = at(c.fs + b, 0, 9);
      disc(c, p[0], p[1], p[2], 9, bandPut(0.8 - b / 50), 1.5);
    }
  }
  //
  const sheets = [];
  if (K.paint > 0)
    for (const sh of SHEETS) {
      const s = shots.find((s) => s.sh.name === sh.shot && sh.t >= s.sh.t0 && sh.t <= s.sh.t1);
      if (!s) continue;
      const c = mk(sh.t, s.sh);
      if (
        !c ||
        Math.hypot(c.p[0] - sh.eye[0], c.p[1] - sh.eye[1], c.p[2] - sh.eye[2]) > 25 ||
        (sh.fov && Math.abs(c.fov - sh.fov) > 2)
      )
        continue;
      c.front0 = new Float32Array(GW * GH).fill(1e9);
      c.layers = [];
      c.lim = new Float32Array(GW * GH);
      c.soft = new Float32Array(GW * GH);
      c.cap = new Float32Array(GW).fill(9);
      c.capD = 0;
      c.groups = [];
      c.mass = [];
      c.shapes = K.shape > 0 ? sh.shapes : null;
      for (const k of sh.strokes || []) {
        const pts = [],
          a = (k.a ?? 1) * K.paint,
          r = k.r || 0.05;
        for (let i = 0; i < k.p.length; i++) {
          const A = k.p[i],
            B = k.p[i + 1] || A,
            n = Math.max(1, Math.ceil(Math.hypot((B[0] - A[0]) * ASP, B[1] - A[1]) / (r * 0.4)));
          for (let m = 0; m < n; m++) pts.push([mix(A[0], B[0], m / n), mix(A[1], B[1], m / n)]);
        }
        if (k.k === 'open') {
          for (const [u, v] of pts) {
            const g = hit(c, u, v);
            if (g)
              disc(
                c,
                g[0],
                g[1] + 3,
                g[2],
                Math.max(5, r * 2 * Math.hypot(g[0] - c.p[0], g[2] - c.p[2]) * c.th),
                (q, w) => {
                  const l = w - 20 - w * 0.06;
                  if (l > c.soft[q]) c.soft[q] = l;
                },
              );
          }
          continue;
        }
        if (k.k === 'cap') {
          for (const [u, v] of pts) {
            const i = ci(u * 2 - 1);
            c.cap[i] = Math.min(c.cap[i], 1 - v * 2);
          }
          c.capD = k.d?.[1] || 1e4;
          continue;
        }
        const M = new Float32Array(GW * GH);
        for (const [u, v] of pts) {
          const R = r * GH,
            X = u * GW,
            Y = v * GH;
          for (let j = Math.max(0, Math.floor(Y - R)); j <= Math.min(GH - 1, Y + R); j++)
            for (let i = Math.max(0, Math.floor(X - R)); i <= Math.min(GW - 1, X + R); i++) {
              const d = Math.hypot(i + 0.5 - X, j + 0.5 - Y) / R;
              if (d < 1) {
                const w = a * (1 - ss(0.45, 1, d));
                if (w > M[j * GW + i]) M[j * GW + i] = w;
              }
            }
        }
        c.layers.push({ k: k.k, M, d: k.d || [0, 1e9] });
      }
      sheets.push(c);
      st.sheets++;
    }
  //
  const recs = [];
  const see = (t, far) => {
    const h = far ? t.height : drawn(t),
      y = t.y + h * 0.7;
    let px = 0,
      dmin = 1e9;
    for (const c of eyes) {
      const q = proj(c, t.x, y, t.z);
      if (!q || Math.abs(q.x) > 1.15 || Math.abs(q.y) > 1.3) continue;
      const s = (h * 540) / c.th / q.w;
      if (s > px) px = s;
      if (q.w < dmin) dmin = q.w;
      const k = cj(q.y) * GW + ci(q.x);
      if (c.band[k] > 0 && q.w > c.bd[k] && q.w < c.front[k]) c.front[k] = q.w;
    }
    for (const c of sheets) {
      const q = proj(c, t.x, y, t.z);
      if (!q || Math.abs(q.x) > 1.05 || q.y > 1 || q.y < -1.3) continue;
      const k = cj(q.y) * GW + ci(q.x);
      if (q.w < c.front0[k]) c.front0[k] = q.w;
    }
    return px > 4 ? { t, h, px, d: dmin, far } : null;
  };
  for (const t of list) {
    const r = see(t, false);
    if (r) recs.push(r);
  }
  for (const t of fars) {
    const r = see(t, true);
    if (r) recs.push(r);
  }
  //
  const spread = (A, n = 2) => {
    const B = A.slice();
    for (let j = 0; j < GH; j++)
      for (let i = 0; i < GW; i++) {
        let m = A[j * GW + i];
        for (let b = -n; b <= n; b++)
          for (let a = -n; a <= n; a++) {
            const x = i + a,
              y = j + b;
            if (x >= 0 && y >= 0 && x < GW && y < GH && A[y * GW + x] < m) m = A[y * GW + x];
          }
        B[j * GW + i] = m;
      }
    return B;
  };
  for (const c of eyes) c.front = spread(c.front);
  for (const c of sheets) c.front0 = spread(c.front0, 3);
  //
  //
  const massAt = (x, y, z, h) => {
    let m = 0;
    for (const c of sheets)
      for (const M of c.mass) {
        const q = proj(c, x, y + h * 0.7, z);
        if (!q || q.w < M.d[0] || q.w > M.d[1]) continue;
        const u = q.x * 0.5 + 0.5,
          v = 0.5 - q.y * 0.5,
          P = M.p;
        if (v < P[0][1] - 0.12 || v > 1.5) continue;
        let i = 0;
        while (i < P.length - 2 && v > P[i + 1][1]) i++;
        const A = P[i],
          B = P[i + 1],
          k = (v - A[1]) / (B[1] - A[1]),
          edge = mix(A[0], B[0], clamp(k, -1.5, 1.5));
        const g = cell(x, z, 18, 7341, {});
        const e = (u - edge) * M.side * ASP + 0.05 * (g.a - 0.5) + 0.02 * vn(x / 7, z / 7, 7342);
        const w = (e > 0 ? ss(0, 0.03, e) : -ss(0, 0.04, -e) * (1 - ss(0.08, 0.16, -e))) * (M.a ?? 1) * K.frame;
        if (Math.abs(w) > Math.abs(m)) m = w;
      }
    return m;
  };
  //
  const SH = { in: 0, deep: 0, larch: 0, gap: 0 };
  const shapeAt = (x, y, z, h) => {
    SH.in = SH.deep = SH.larch = SH.gap = 0;
    for (const c of sheets) {
      const Z = c.shapes;
      if (!Z) continue;
      const q = proj(c, x, y + Math.min(h, 26) * 0.6, z);
      if (!q || q.w < Z.d[0] || q.w > Z.d[1]) continue;
      const u = q.x * 0.5 + 0.5,
        v = 0.5 - q.y * 0.5,
        b = Z.box,
        w = q.w;
      const g = cell(x, z, 16, 7351, {}),
        wob = 0.8 * (g.a - 0.5) + 0.45 * vn(x / 30, z / 30, 7352);
      SH.in =
        ss(b[0], b[0] + 0.05, u + 0.03 * wob) * ss(b[1], b[1] + 0.04, v) * (1 - ss(Z.d[1] - 120, Z.d[1], w)) * K.shape;
      if (SH.in <= 0) continue;
      const gq = proj(c, x, y + 2, z),
        gu = gq.x * 0.5 + 0.5,
        gv = 0.5 - gq.y * 0.5;
      for (const s of Z.list) {
        const gap = s.k === 'gap',
          U = gap ? gu : u,
          V = gap ? gv : v;
        let m = 9;
        for (let i = 0; i < s.p.length - 1; i++) {
          const A = s.p[i],
            B = s.p[i + 1],
            dx = (B[0] - A[0]) * ASP,
            dy = B[1] - A[1],
            ex = (U - A[0]) * ASP,
            ey = V - A[1];
          const t = sat((ex * dx + ey * dy) / (dx * dx + dy * dy || 1));
          m = Math.min(m, Math.hypot(ex - dx * t, ey - dy * t) / mix(A[2], B[2], t));
        }
        SH[s.k] = Math.max(SH[s.k], (1 - ss(0.6, 1.2, m + wob * (gap ? 0.5 : 1))) * SH.in);
      }
    }
    return SH;
  };
  //
  for (const c of sheets)
    for (const s of c.shapes?.list || [])
      if (s.k === 'gap')
        for (const [u, v, r] of s.p) {
          const g = hit(c, u, v);
          if (!g) continue;
          const d = Math.hypot(g[0] - c.p[0], g[2] - c.p[2]);
          disc(c, g[0], g[1] + 2, g[2], r * 1.7 * d * c.th, (k, w) => {
            if (w - 8 > c.lim[k]) c.lim[k] = w - 8;
          });
        }
  const F0 = { band: 0, dark: 0, lift: 0, thin: 0, low: 0, tall: 0, gold: 0, fill: 0, rock: 0, keep: 0 };
  const fields = (x, y, z, h, o) => {
    Object.assign(o, F0);
    for (const c of eyes) {
      let b = 0;
      for (const u of [0.6, 0.9]) {
        const q = proj(c, x, y + h * u, z);
        if (!q || Math.abs(q.x) > 1 || Math.abs(q.y) > 1) continue;
        const k = cj(q.y) * GW + ci(q.x),
          v = c.band[k];
        if (v <= 0 || q.w < c.bd[k] - 5) continue;
        const f = c.front[k],
          e = v * (1 - ss(f + 30 + f * 0.06, f + 90 + f * 0.15, q.w)) * (c.wide ? c.bw : 0.5);
        if (e > b) b = e;
      }
      if (b > o.band) o.band = b;
    }
    for (const c of sheets) {
      const q = proj(c, x, y + h * 0.65, z);
      if (!q || Math.abs(q.x) > 1.05 || q.y > 1 || q.y < -1.6) continue;
      const k = cj(q.y) * GW + ci(q.x),
        f = c.front0[k],
        w = q.w,
        inside = q.y >= -1.3;
      for (const l of c.layers) {
        if (w < l.d[0] || w > l.d[1]) continue;
        let e = 0;
        if (l.k === 'rock' || l.k === 'keep') {
          //
          for (const u of [0.4, 0.65, 0.9]) {
            const p = proj(c, x, y + h * u, z);
            if (p && p.y > -1.08 && p.y < 1) e = Math.max(e, l.M[cj(p.y) * GW + ci(p.x)]);
          }
        } else if (inside && l.M[k] > 0)
          e =
            l.M[k] *
            (l.k === 'dark'
              ? 1 - ss(f + 30 + f * 0.08, f + 80 + f * 0.2, w)
              : 1 - ss(f + 60 + f * 0.2, f + 140 + f * 0.4, w));
        if (e > o[l.k]) o[l.k] = e;
      }
    }
    o.dark = Math.max(o.dark, o.band * K.dark);
    return o;
  };
  //
  const clearers = [...eyes, ...sheets];
  const room = (x, y, z, h, r, soft) => {
    let top = 1e4;
    for (const c of clearers) {
      const B = soft ? c.soft : c.lim;
      if (!B) continue;
      const a = proj(c, x, y, z);
      if (!a) continue;
      const ax = a.x,
        ay = a.y,
        w = a.w;
      const b = proj(c, x, y + h, z);
      if (!b) continue;
      const by = b.y,
        rx = r / w / c.tw;
      if (ax + rx < -1 || ax - rx > 1 || by < -1 || ay > 1) continue;
      let v = 9;
      const j0 = cj(by),
        j1 = cj(ay);
      for (let j = j1; j >= j0 && v === 9; j--) {
        const fy = 1 - ((j + 0.5) / GH) * 2,
          u = sat((fy - ay) / Math.max(1e-4, by - ay)),
          ww = rx * (1 - 0.75 * u);
        for (let i = ci(ax - ww), e = ci(ax + ww); i <= e; i++)
          if (B[j * GW + i] > w) {
            v = 1 - ((j + 1) / GH) * 2;
            break;
          }
      }
      if (!soft && c.cap && w < c.capD) v = Math.min(v, c.cap[ci(ax)]);
      if (v < 9) top = Math.min(top, yFor(c, x, z, v) - y);
    }
    return top;
  };
  //
  const LIB = {};
  for (const m of LIBRARY.slice(0, 200)) (LIB[m.sp + '/' + m.cls] ||= []).push(m.name);
  const modelOf = (sp, cls, id) => {
    const l = LIB[sp + '/' + cls];
    return l ? cls + '/' + l[Math.min(l.length - 1, (hash1(id * 13 + 5) * l.length) | 0)] : '';
  };
  const setModel = (t, sp, name, salt) => {
    const [cls, nm] = name.split('/'),
      l = LIB[sp + '/' + cls];
    if (!l) return false;
    const want = l.indexOf(nm);
    if (want < 0) return false;
    let id = 13000000 + 64 * ((ih(Math.round(t.x * 8), Math.round(t.z * 8), 4400 + salt) * 0x1ffff) | 0);
    for (let i = 0; i < 63 && Math.min(l.length - 1, (hash1(id * 13 + 5) * l.length) | 0) !== want; i++) id++;
    t.cls = cls;
    t.id = id;
    return true;
  };
  const pickOf = (l, u) => l[Math.min(l.length - 1, (u * l.length) | 0)];
  //
  const LG = T.ledge;
  const rockMemo = new Map();
  //
  const rockAt = (x, z) => {
    const k = (Math.floor(x / 4) + 8192) * 16384 + Math.floor(z / 4) + 8192;
    let v = rockMemo.get(k);
    if (v !== undefined) return v;
    const cx = Math.floor(x / 4) * 4 + 2,
      cz = Math.floor(z / 4) * 4 + 2,
      e = 6;
    const sl = Math.hypot(S.H(cx + e, cz) - S.H(cx - e, cz), S.H(cx, cz + e) - S.H(cx, cz - e)) / (2 * e);
    let r = ss(0.75, 1.4, sl) * 0.8;
    if (T.flintTopAt?.(cx, cz) != null) r = Math.max(r, 0.85);
    else if (LG?.onRock?.(cx, cz))
      r = Math.max(
        r,
        sat((LG.at('rock', cx, cz) || 0) * 0.9 + (T.rockClaim?.(cx, cz) || 0) * 0.4) * ss(0.3, 0.8, sl + 0.2),
      );
    else r = Math.max(r, ss(0.55, 0.9, T.rockAt?.(cx, cz) || 0) * ss(0.4, 0.9, sl));
    rockMemo.set(k, r);
    return r;
  };
  const trackD = (x, z) => {
    if (!S.F.inside(x, z)) return 400;
    const q = S.track(x, z);
    return q.s < C.s0 - 30 || q.s > mouth + 20 ? Math.max(q.d, 60 + Math.max(C.s0 - 30 - q.s, q.s - mouth - 20)) : q.d;
  };
  //
  const drift = (x, z) => {
    const w = 30 * vn(x / 120, z / 120, 7101);
    return fbm((x + w) / 60 + (z - w) / 160, (z - w) / 130, 2, 7102) + 0.18 * vn(x / 18, z / 18, 7103);
  };
  const save = (t) => undo.push([t, { ...t }]);
  const resize = (t, h) => {
    const k = h / t.height;
    t.radius = (t.radius || t.height * 0.16) * Math.pow(k, 0.72);
    t.height = h;
    if (t.h0) t.h0 *= k;
  };
  const toSpecies = (t, sp) => {
    const a = SPI[t.species],
      b = SPI[sp];
    if (a === b) return;
    if (a !== undefined && b !== undefined)
      t.radius = ((t.radius || 3) * crownOut(b, t.height, 0.4)) / crownOut(a, t.height, 0.4);
    t.species = sp;
    delete t.specimen;
    if (b === 0) {
      t.hue = 0.36 + 0.2 * ih(t.id | 0, 5, 77);
      t.tone = 1.0 + 0.2 * (ih(t.id | 0, 6, 77) - 0.5);
      t.wide = 1.13 + 0.3 * (ih(t.id | 0, 7, 77) - 0.5);
    } else if (a === 0) {
      t.hue = 0.3 + 0.4 * ih(t.id | 0, 5, 77);
      t.tone = 0.965 + 0.25 * (ih(t.id | 0, 6, 77) - 0.5);
      t.wide = 1.18 + 0.35 * (ih(t.id | 0, 7, 77) - 0.5);
    }
    if (t.cls && !LIB[sp + '/' + t.cls]) t.cls = t.height < 6 ? 'sap' : t.height < 11 ? 'young' : 'mid';
  };
  const edited = (t, gone) => {
    if (hold) hold.edit(t, undo[undo.length - 1][1], gone);
  };
  //
  const FN = 96,
    FC = 24,
    FG = { x0: ox - 1152, z0: oz - 1152, c: FC, n: FN, g: new Uint8Array(FN * FN), keep: [] };
  const fsum = new Float32Array(FN * FN),
    fcnt = new Float32Array(FN * FN),
    earlyFar = new Map();
  const gone = new Set(),
    o = {},
    A = {},
    B = {};
  const last = shots[shots.length - 1];
  //
  const sweep = (x, y, z) => {
    let m = 0;
    const E = last.eyes;
    for (let i = 0; i + 1 < E.length; i++) {
      const a = proj(E[i], x, y, z);
      if (!a || Math.abs(a.x) > 1.2 || Math.abs(a.y) > 1.2) continue;
      const ax = a.x,
        ay = a.y,
        b = proj(E[i + 1], x, y, z);
      if (!b) continue;
      m = Math.max(m, Math.hypot((b.x - ax) * 960, (b.y - ay) * 540) / (E[i + 1].t - E[i].t));
    }
    return m;
  };
  for (const R of recs) {
    const t = R.t,
      { x, y, z } = t;
    if (farLand(x, y, z)) continue;
    const ep = earlyPx(x, y, z, R.h);
    if (ep > (R.far ? 6 : 10)) {
      st.early++;
      if (R.far) {
        const k = (Math.floor(x / 200) + 100) * 1000 + Math.floor(z / 200) + 100;
        const e = earlyFar.get(k) || [0, 0, 0];
        e[0] += x;
        e[1] += z;
        e[2]++;
        earlyFar.set(k, e);
      }
      continue;
    }
    const hx = Math.round(x * 8),
      hz = Math.round(z * 8),
      u = (n) => ih(hx, hz, 7200 + n);
    const edgeW =
      (z > oz + 30 ? ss(1, 8, seamDist(x, z)) : ss(4, 40, seamDist(x, z))) *
      (1 - ss(REACH - 200, REACH, Math.hypot(x - ox, z - oz)));
    fields(x, y, z, R.h, o);
    const coh = cell(x, z, R.far ? 70 : 48, 7301, A),
      grp = cell(x, z, R.far ? 26 : 15, 7311, B);
    const n1 = box(den, x, z, 1),
      n3 = box(den, x, z, 3),
      share = n3 > 0 ? box(gold, x, z, 3) / n3 : 0;
    const ms = massAt(x, y, z, R.h),
      mass = sat(ms),
      halo = sat(-ms);
    const sh = shapeAt(x, y, z, R.h),
      zin = sh.in * edgeW,
      deep = sh.deep * edgeW * (1 - mass),
      drift1 = sh.larch * edgeW * (1 - mass),
      hole = sh.gap * edgeW;
    const dr = drift(x, z),
      dark = sat(o.dark) * edgeW;
    //
    const want =
      clamp(
        Math.max(share, 0.1) * ss(-0.1, 0.3, dr + 0.4 * (grp.b - 0.5)) * 3.6 +
          0.75 * o.gold * ss(-0.5, 0.3, dr + 0.6 * (grp.b - 0.5) + 0.3),
        0,
        0.85,
      ) *
      (1 - ss(0.2, 0.55, dark));
    if (R.far) {
      st.far++;
      const k = Math.floor((z - FG.z0) / FC) * FN + Math.floor((x - FG.x0) / FC);
      const g =
        (1 - 0.35 * dark) *
        (1 - 0.4 * mass) *
        (1 - 0.22 * deep) *
        (1 + 0.12 * o.lift) *
        (1 + 0.16 * (coh.c - 0.5) * edgeW);
      if (k >= 0 && k < FN * FN) {
        fsum[k] += g;
        fcnt[k]++;
      }
      let touched = false;
      const sv = () => {
        if (!touched) {
          save(t);
          touched = true;
        }
      };
      if (t.species !== 'larch' && drift1 > 0.4 && u(1) < 0.65 * drift1) {
        sv();
        t.species = 'larch';
        t.hue = 0.35 + 0.3 * u(3);
      } else if (
        t.species === 'larch' &&
        u(1) <
          (mass > 0.3
            ? 1
            : zin > 0.5 && drift1 < 0.3
              ? 0.85
              : dark > 0.2
                ? ss(0.15, 0.5, dark)
                : K.gold * edgeW * 0.3 * ss(0.0, -0.4, dr))
      ) {
        sv();
        t.species = u(2) < 0.5 ? 'fir' : 'spruce';
        t.hue = u(3);
        st.farFir++;
      } else if (t.species !== 'larch' && o.gold > 0.3 && u(1) < o.gold * 0.5 && dark < 0.2) {
        sv();
        t.species = 'larch';
        t.hue = 0.35 + 0.3 * u(3);
      }
      const lim = room(x, y, z, t.height, (t.radius || 4) * 0.8);
      let h = t.height * (1 - 0.25 * o.low - 0.3 * o.thin) * (1 + 0.2 * o.tall + 0.25 * mass);
      const sl = room(x, y, z, h, 3, true);
      if (sl < h) h = Math.max(sl, h * mix(0.4, 0.6, dark) * (0.85 + 0.3 * u(4)));
      if (lim < h) h = lim * (0.75 + 0.25 * u(4));
      if (h < 6 || hole > 0.5 || (o.thin > 0 && u(5) < o.thin * 0.5 * K.thin)) {
        gone.add(t);
        st.cut++;
        continue;
      }
      if (Math.abs(h - t.height) > 0.5) {
        sv();
        resize(t, h);
        st.lowered++;
      }
      continue;
    }
    st.seen++;
    if (dark > 0.3) st.band++;
    save(t);
    const live = SPI[t.species] !== undefined && t.form !== 'snag' && t.form !== 'dead';
    const td = trackD(x, z),
      nearT = 1 - ss(25, 110, td),
      rock = R.d < 700 ? rockAt(x, z) : 0;
    const vk = K.vary * edgeW;
    let h = R.h;
    //
    const age = sat(coh.a * 1.1 - 0.05 + 0.25 * (grp.a - 0.5));
    const young = ss(0.3, 0.12, age),
      old = ss(0.68, 0.85, age);
    const rim = 1 - ss(2, 9, n1),
      openE = sat(rim + (1 - ss(10, 40, n3)) * 0.5);
    let f = 1.14 + 0.3 * (age - 0.5) - 0.1 * young + 0.08 * old + 0.28 * (grp.core - 0.5) + 0.18 * (grp.c - 0.5);
    const role = u(6);
    if (role < 0.1 + 0.08 * old)
      f *= 1.22 + 0.15 * u(7); //
    else if (role < 0.28)
      f *= 0.68 + 0.18 * u(7); //
    else f *= 0.9 + 0.2 * u(7);
    //
    const bay = vn(x / 13, z / 13, 7321) + 0.5 * vn(x / 5, z / 5, 7322);
    if (openE > 0.2) f *= 1 - openE * 0.3 * ss(-0.2, 0.6, bay);
    //
    const gap = (1 - ss(0.05, 0.3, grp.core)) * ss(0.55, 0.75, grp.b) * (1 - dark);
    f *= 1 - 0.35 * gap;
    if (t.height > 7) h *= mix(1, f, vk);
    //
    const cap = mix(36, 30, nearT);
    if (h > cap) h = cap + (h - cap) * 0.4;
    //
    const was = t.cw === 1 && t.seat && t.height > 22;
    if (nearT > 0 && h > 13) h = mix(h, 13 + (h - 13) * 0.7, nearT * K.slim * edgeW * (t.cw === 2 ? 0.4 : 1));
    if (was) h = Math.min(h, mix(h, 26 + 8 * u(8), 0.4 * (1 - o.keep)));
    let drop = false;
    if (rock > 0.3 && live && o.keep < 0.5) {
      const lim = mix(32, 16, ss(0.3, 0.9, rock)) * (0.8 + 0.4 * u(9));
      if (h > lim) {
        h = mix(h, lim, edgeW);
        st.rock++;
      }
    }
    //
    const tal = R.d < 700 && z > oz ? sat((T.talusAt?.(x, z) || 0) * 1.5) : 0;
    const rk = sat(Math.max(o.rock, RK.tal * tal) * K.rock * (1 - o.keep));
    if (rk > 0.05 && live) {
      //
      const g = 0.6 * grp.c + 0.4 * u(27);
      if (R.h > 11 && g < rk * (0.55 + 0.4 * ss(14, 28, R.h))) {
        st.rock++;
        if (u(28) < RK.cut) drop = true;
        else h = Math.min(h, RK.lo + RK.span * u(29));
      } else if (h > 12) h = mix(h, 12 + (h - 12) * RK.rest, rk);
    }
    //
    h *= (1 - 0.4 * o.low * (0.8 + 0.4 * u(30))) * (1 + 0.3 * o.tall);
    //
    if (mass > 0 && live) h = mix(h, Math.max(h * 1.2, 24 + 12 * grp.core + (role < 0.3 ? 12 : 0) + 8 * u(32)), mass);
    if (halo > 0) h *= 1 - 0.3 * halo;
    //
    if (zin > 0 && live && o.low < 0.3) h = mix(h, clamp(h * (1 + 0.15 * deep), Math.min(h, 10), 36), zin * (1 - mass));
    if (hole > 0.45 + 0.2 * (u(34) - 0.5)) {
      drop = true;
      st.thinned++;
    } else if (o.thin > 0) {
      const th = sat(o.thin * K.thin),
        clumpK = ss(0.25, 0.75, grp.c * 0.7 + 0.3 * grp.core + 0.15 * bay);
      if (u(11) < th * (0.9 - 0.8 * clumpK)) drop = true;
      h *= 1 - th * (0.35 - 0.2 * clumpK);
      if (drop) st.thinned++;
    } else if (gap > 0.7 && u(11) < 0.3 * vk && n1 > 10) drop = true;
    else if (openE > 0.4 && bay > 0.6 && u(11) < 0.4 * vk && dark < 0.3) drop = true;
    //
    const r = clamp(h * 0.13, 1.5, 4.5);
    let lim = room(x, y, z, h, r);
    if (S.F.inside(x, z)) {
      lim = Math.min(lim, S.gladeRoom(x, y, z, 2), S.wedgeRoom(x, y, z));
      if (h > R.h && mass < 0.3)
        lim = Math.min(lim, Math.max(R.h, Math.min(S.room(x, y, z), S.lineRoom(x, y, z, r * 1.5))));
    }
    if (h > R.h && Q?.roomAt && !S.F.inside(x, z) && mass < 0.3) lim = Math.min(lim, Math.max(R.h, Q.roomAt(x, y, z)));
    const sl = room(x, y, z, h, r, true);
    if (sl < h) {
      h = Math.max(sl * (0.8 + 0.3 * u(12)), h * mix(0.35, 0.55, dark) * (0.85 + 0.3 * u(12)));
      st.lowered++;
    }
    if (lim < h) {
      h = Math.max(lim * (0.72 + 0.28 * u(12)), lim < 4.5 && u(31) < 0.5 ? 5 + 3 * u(12) : 0);
      st.lowered++;
      if (h < 4.5) {
        drop = true;
        st.cut++;
      }
    }
    if (drop || h < 2.5) {
      gone.add(t);
      edited(t, true);
      continue;
    }
    h = Math.max(h, 3);
    //
    if (live && t.species !== 'pine') {
      const isL = t.species === 'larch';
      if (isL && mass > 0.3) {
        toSpecies(t, grp.a < 0.6 ? 'spruce' : 'fir');
        st.toFir++;
      } else if (zin > 0.5 && mass < 0.3) {
        //
        const pl = 0.72 * ss(0.25, 0.75, drift1) * (1 - ss(0.5, 0.9, dark)) + 0.04 * (1 - deep),
          pick = 0.5 * u(13) + 0.5 * grp.b;
        if (isL && pick >= pl + (drift1 > 0.3 ? 0.1 : 0.06 * (1 - deep))) {
          toSpecies(t, grp.a < 0.65 ? 'spruce' : 'fir');
          st.toFir++;
        } else if (!isL && h > 7 && pick < pl) {
          toSpecies(t, 'larch');
          st.toLarch++;
        }
      } else if (
        isL &&
        (dark > 0.25
          ? u(13) < ss(0.2, 0.5, dark)
          : u(13) < K.gold * edgeW * clamp(1 - want / Math.max(share, 0.05), 0, 0.8) * 0.9)
      ) {
        toSpecies(t, grp.a < 0.5 !== u(14) < 0.25 ? 'spruce' : 'fir');
        st.toFir++;
      } else if (
        !isL &&
        h > 8 &&
        dark < 0.25 &&
        mass < 0.2 &&
        rock < 0.6 &&
        u(13) <
          K.gold * edgeW * clamp((want - share) / Math.max(0.2, 1 - share), 0, 0.85) * (1 - 0.4 * nearT * (1 - o.gold))
      ) {
        toSpecies(t, 'larch');
        st.toLarch++;
      }
    }
    const was0 = undo[undo.length - 1][1];
    //
    const setH = () => {
      let s = h / jit(t, h);
      if (s <= 6) s = h;
      resize(t, s);
    };
    setH();
    if (Math.abs(t.height - was0.height) > 0.01 || t.species !== was0.species) edited(t, false);
    //
    let wide = 1,
      taper = 0,
      gain = 1,
      fade = 0,
      calm = 0;
    if (live && HABIT[t.species]) {
      const H = HABIT[t.species],
        L0 = t.species === 'larch',
        m = u(15),
        m2 = u(16),
        vis = ss(30, 70, R.px);
      const deadP =
        K.dead *
        (0.006 + 0.03 * old + 0.02 * openE + 0.02 * gap + 0.02 * rock) *
        (1 - dark) *
        (1 - mass) *
        (1 - 0.7 * zin) *
        vis;
      if (h > 12 && m < deadP * 0.5 && t.cw !== 2) {
        t.species = 'snag';
        t.form = 'snag';
        t.vigor = 0;
        t.wide = 1;
        setModel(t, 'snag', pickOf(SNAGS, m2), 1);
        resize(t, h * (0.8 + 0.2 * u(17)));
        st.snag++;
        edited(t, false);
        t.cwk = pack(0.95, 0, 0, 1, 0, 0, 0);
        continue;
      }
      if (h < 6) t.cls = 'sap';
      else if (h < 11) {
        if (t.cls !== 'under' || L0) t.cls = !L0 && m2 < 0.5 ? 'under' : 'young';
      } else if (t.cw === 2) setModel(t, t.species, pickOf(H.slim, m2), 2);
      else if (deep > 0.5 && !L0 && u(18) < 0.6) {
        t.form = 'normal';
        setModel(t, t.species, pickOf(H.full, m2), 10);
      } else if (mass > 0.4) {
        t.form = 'normal';
        setModel(t, t.species, pickOf(role < 0.3 ? H.lead : H.full, m2), 8);
      } else if (m < deadP * 1.6) {
        setModel(t, t.species, pickOf(H.hurt, m2), 3);
        t.form = 'normal';
        st.hurt++;
      } else if (vk > 0.3 && nearT > 0.5) {
        const cur = modelOf(t.species, t.cls, t.id | 0),
          chunky = H.chunky.includes(cur);
        if (t.form !== 'normal' && t.form !== 'flagged') t.form = 'normal';
        if (chunky && u(18) < 0.35 + 0.55 * nearT) setModel(t, t.species, pickOf(H.slim, m2), 4);
        else if (old > 0.4 && h > 20 && u(18) < 0.35) setModel(t, t.species, pickOf(H.old, m2), 5);
        else if (u(18) < (L0 ? 0.45 : 0.22)) setModel(t, t.species, pickOf(H.odd, m2), 6);
        else if (
          u(18) > 0.85 ||
          (t.cls && (!LIB[t.species + '/' + t.cls] || t.cls === 'under' || t.cls === 'young' || t.cls === 'sap'))
        )
          setModel(t, t.species, pickOf(H.slim, m2), 7);
      }
      setH();
      //
      wide =
        1.04 -
        K.slim * (0.14 * nearT + 0.05 * nearT * ss(20, 32, h)) +
        0.2 * (u(19) - 0.5) * vk +
        0.1 * (grp.b - 0.5) +
        0.06 * openE;
      if (h < 9) wide = mix(wide, 1.05, 0.6);
      if (dark > 0.3) wide += 0.06 * dark;
      taper = K.slim * nearT * sat(0.1 + 0.6 * u(20) + 0.3 * nearT) * (h > 10 ? 1 : 0.3);
      t.lean = Math.min(0.1, (t.lean || 0.02) * (0.7 + 0.9 * u(23)));
      if (vk > 0.3) {
        t.clump = grp.id;
        if (L0) t.warm = clamp((coh.b - 0.5) * 1.2 + (grp.c - 0.5) * 0.8, -1, 1);
      }
      //
      gain = 1 + vk * (0.26 * (grp.a - 0.5) + 0.3 * (coh.c - 0.5) + 0.1 * young - 0.12 * old + 0.08 * (u(24) - 0.5));
      if (L0) {
        gain *= 1.0 + 0.12 * (u(25) - 0.5);
        fade = 0.05 * u(26) * coh.b;
      }
    }
    //
    if (dark > 0) {
      gain = mix(gain, 0.78 + 0.16 * (grp.a - 0.5), dark);
      calm = Math.max(calm, dark);
      fade = Math.max(fade, 0.06 * dark);
    }
    gain *= 1 + 0.25 * o.lift;
    if (zin > 0 && live) {
      //
      const L1 = t.species === 'larch',
        base = 1 + 0.7 * (gain - 1);
      const g2 = L1
        ? mix(base, 1.0 + 0.16 * (grp.a - 0.5) + 0.1 * (u(25) - 0.5), drift1)
        : mix(base, 0.7 + 0.16 * (grp.a - 0.5), deep);
      gain = mix(gain, g2, zin);
      calm = Math.max(calm, 0.45 * deep, 0.2 * drift1);
      if (L1) fade = Math.max(fade, 0.1 * drift1);
      wide = mix(wide, 1.08, deep);
      wide = mix(wide, 1.02, drift1 * (L1 ? 1 : 0));
      taper *= 1 - 0.5 * Math.max(deep, drift1);
    }
    if (mass > 0) {
      gain = mix(gain, 0.52 + 0.16 * (grp.a - 0.5) + 0.08 * (u(33) - 0.5), mass);
      calm = Math.max(calm, 0.7 * mass);
      wide = mix(wide, 1.2 + 0.15 * u(19), mass);
      taper *= 1 - 0.6 * mass;
    }
    if (halo > 0) gain *= 1 + 0.12 * halo;
    //
    const sw = ss(140, 230, sweep(x, y + h * 0.6, z)) * K.calm;
    if (sw > 0) {
      calm = Math.max(calm, 0.7 * sw);
      gain *= 1 - 0.06 * sw;
      if (t.species === 'larch') gain *= 1 - 0.08 * sw;
    }
    gain = mix(1, gain, edgeW);
    fade *= edgeW;
    wide = mix(1, wide, edgeW);
    t.cwk = pack(gain, fade, calm * edgeW, wide, taper * edgeW, 0, edgeW);
  }
  //
  const add = [],
    seat = hasSeams(ctx),
    occ = new Set(),
    oc = (x, z) => (Math.floor(x / 4) + 8192) * 16384 + Math.floor(z / 4) + 8192;
  for (const t of trees) if (!t.skip && !gone.has(t) && mineAt(t.x, t.z)) occ.add(oc(t.x, t.z));
  const footAt = (x, z) => Math.max(S.works.footAt?.(x, z) || 0, ctx.works?.footprintAt?.(x, z) || 0);
  const cam0 = wides[wides.length >> 1] || eyes[0];
  const plant = (x, z, h, o2 = {}) => {
    if (!mineAt(x, z) || seamDist(x, z) < 10) return null;
    const hx = Math.round(x * 8),
      hz = Math.round(z * 8),
      u = (n) => ih(hx, hz, 7400 + n);
    let y = S.H(x, z) - 0.6;
    const w = S.water(x, z);
    if ((w != null && w > y) || S.shore(x, z) < 5) return null;
    if (earlyPx(x, y, z, h) > 6 || farLand(x, y, z)) return null;
    if (S.F.inside(x, z)) {
      const q = S.track(x, z);
      if (q.s > C.s0 - 40 && q.s < mouth + 10 && q.d < Math.max(12, S.bridgeHalf(q.s, y) + 5)) return null;
      if (
        S.kept(x, z, 4) ||
        footAt(x, z) > 0.1 ||
        S.scour(x, y, z) > 0.4 ||
        S.creekD(x, z) < 10 ||
        (S.fore(x, z) > 0.3 && !o2.frame)
      )
        return null;
      h = Math.min(h, S.gladeRoom(x, y, z, 3), S.wedgeRoom(x, y, z), S.lineRoom(x, y, z, 5));
      if (!o2.frame) h = Math.min(h, S.room(x, y, z));
    } else if (Q?.blocked?.(x, y, z, h)) return null;
    if (Q?.blocked && S.F.inside(x, z) && S.track(x, z).lat < -20 && Q.blocked(x, y, z, h)) return null;
    const lim = room(x, y, z, h, 3.5);
    if (lim < h) h = lim * (0.8 + 0.2 * u(1));
    if (!o2.frame) {
      const sl = room(x, y, z, h, 3, true);
      if (sl < h) return null;
    }
    if (!o2.frame && !o2.shaped) {
      const sh = shapeAt(x, y, z, h);
      if (sh.larch > 0.2 || sh.gap > 0.1) return null;
    }
    if (h < (o2.min || 7)) return null;
    if (seat) {
      const s = treeSeat(ctx, { x, y, z, height: h });
      if (s == null) return null;
      y = Math.min(y, s);
    }
    const sp = o2.sp || (u(2) < 0.55 ? 'spruce' : 'fir'),
      v = 0.9 + 0.18 * u(3),
      shade = 1 - S.lit(x, y + h * 0.7, z);
    const t = {
      x,
      y,
      z,
      id: 0,
      species: sp,
      age: clamp(0.25 + h / 40, 0.1, 1),
      height: h,
      yaw: u(4) * 6.2832,
      tint: [v, v, v],
      hue: sp === 'larch' ? 0.45 : 0.3 + 0.4 * u(5),
      vigor: 0.8,
      crowd: 0.6,
      form: 'normal',
      hero: false,
      radius: crownOut(SPI[sp], h, 0.4),
      openYaw: u(4) * 6.2832,
      edge: 0.3,
      s2: 1,
      s2face: cam0.az,
      second: true,
      lean: 0.01 + 0.05 * u(6) * u(6),
      leanYaw: u(7) * 6.2832,
      s2w: 0.3 + 0.3 * shade,
      dress: 1,
      wild: 1,
      wide: (sp === 'larch' ? 1.13 : 1.18) + 0.3 * (u(8) - 0.5),
      tone: (sp === 'larch' ? 1.0 : 0.965) + 0.25 * (u(9) - 0.5),
      warm: u(10) - 0.5,
      cls: 'mid',
      clump: o2.clump ?? cell(x, z, 15, 7311).id,
      crowding: 0.7,
      edgeAmt: 0.3,
      layer: h < 10 ? 'regen' : 'canopy',
      fill: 0.1 + 0.3 * shade,
      cw: 4,
      seat: true,
    };
    const H = HABIT[sp];
    if (h < 11) {
      t.cls = h < 6 ? 'sap' : 'young';
      t.id = 13000000 + ((u(11) * 1e6) | 0);
    } else setModel(t, sp, o2.model || pickOf(u(12) < 0.7 ? H.slim : H.odd, u(13)), 9);
    t.cwk = pack(
      o2.gain ?? 0.95,
      o2.fade ?? 0,
      o2.calm ?? 0,
      o2.wide ?? 0.94 + 0.15 * (u(14) - 0.5),
      o2.frame ? 0.3 : 0.6,
      0,
      1,
    );
    add.push(t);
    occ.add(oc(x, z));
    return t;
  };
  //
  if (K.fill > 0) {
    const most = 420 * K.fill,
      step = 6;
    for (let z = oz - 700; z < oz + 200 && add.length < most; z += step)
      for (let x = Math.ceil((S.seamX(z) + 10) / step) * step; x < ox + 500; x += step) {
        const u = ih(x, z, 7501);
        if (u > 0.5) continue;
        const xx = x + step * ih(x, z, 7502),
          zz = z + step * ih(x, z, 7503),
          n = box(den, xx, zz, 2);
        if (n < 3 || n > 45 || occ.has(oc(xx, zz))) continue;
        const y = gAt(xx, zz);
        let any = false;
        for (const c of wides) {
          const q = proj(c, xx, y + 12, zz);
          if (q && Math.abs(q.x) < 1 && Math.abs(q.y) < 1 && c.band[cj(q.y) * GW + ci(q.x)] > 0.3) {
            any = true;
            break;
          }
        }
        if (!any)
          for (const c of sheets) {
            const q = proj(c, xx, y + 12, zz);
            if (q && Math.abs(q.x) < 1 && Math.abs(q.y) < 1)
              for (const l of c.layers)
                if ((l.k === 'fill' || l.k === 'dark') && l.M[cj(q.y) * GW + ci(q.x)] > 0.3) any = true;
          }
        if (!any) continue;
        fields(xx, y, zz, 18, o);
        const k = Math.max(o.dark * 0.8, o.fill) * (1 - o.thin) * (1 - o.rock) * (1 - o.low);
        if (k < 0.45 || u > 0.4 * k) continue;
        if (S.slope(xx, zz, 3) > 1.1 || rockAt(xx, zz) > 0.5 || (Q?.coverAt && (Q.coverAt(xx, zz).gravel || 0) > 0.5))
          continue;
        const mh = box(hsum, xx, zz, 3) / Math.max(1, box(den, xx, zz, 3));
        if (
          plant(xx, zz, clamp(mh, 13, 22) * (0.75 + 0.45 * ih(x, z, 7504)), {
            gain: 0.66,
            calm: 1,
            fade: 0.06,
            wide: 1.02,
          })
        )
          st.added++;
      }
  }
  //
  for (const c of sheets)
    for (const [fu, fv, n, d0, d1] of c.groups) {
      let best = null;
      for (let d = d0; d <= d1; d += 4)
        for (const du of [-0.02, -0.01, 0, 0.01, 0.02]) {
          const r = rayOf(c, fu + du, fv),
            hl = Math.hypot(r[0], r[2]),
            x = c.p[0] + (r[0] / hl) * d,
            z = c.p[2] + (r[2] / hl) * d;
          if (!mineAt(x, z)) continue;
          const y = S.H(x, z),
            h = yFor(c, x, z, 1 - fv * 2) - y;
          if (h < 16 || h > 58) continue;
          const sl = S.slope(x, z, 3);
          if (sl > 1.8) continue;
          if (hidden(c.p, x, y + h * 0.8, z)) continue;
          const sc = -Math.abs(h - 48) * 0.3 - sl * 4 - d * 0.01 - Math.abs(du) * 100 - 3 * rockAt(x, z);
          if ((!best || sc > best[0]) && room(x, y, z, h, 4) >= h) best = [sc, x, z, h];
        }
      if (!best) continue;
      const [, x, z, h] = best,
        id = 2900000 + st.frame,
        sp = ih(x | 0, z | 0, 7601) < 0.6 ? 'spruce' : 'fir';
      const lead = plant(x, z, h, {
        sp,
        frame: true,
        min: 12,
        clump: id,
        gain: 0.5,
        calm: 0.7,
        wide: 1.35,
        model: pickOf(HABIT[sp].lead, ih(x | 0, z | 0, 7602)),
      });
      if (!lead) continue;
      st.frame++;
      for (let i = 1, got = 1; i < 40 && got < n; i++) {
        const a = ih(x | 0, z | 0, 7610 + i) * 6.283,
          dd = 5 + 11 * ih(x | 0, z | 0, 7650 + i),
          x2 = x + Math.cos(a) * dd,
          z2 = z + Math.sin(a) * dd;
        if (occ.has(oc(x2, z2))) continue;
        const k = 0.92 - 0.025 * dd + 0.15 * (ih(x | 0, z | 0, 7730 + i) - 0.5);
        if (
          plant(x2, z2, lead.height * k, {
            sp,
            frame: true,
            min: 8,
            clump: id,
            gain: 0.52,
            calm: 0.7,
            wide: 1.25,
            model: pickOf(HABIT[sp].full, ih(x | 0, z | 0, 7770 + i)),
          })
        ) {
          st.frame++;
          got++;
        }
      }
    }
  //
  for (const c of sheets)
    for (const M of c.mass) {
      let n = 0;
      for (let d = M.d[0]; d < M.d[1] && n < 160; d += 7)
        for (let s = 0; s < 0.3; s += 7 / (d * 2 * c.tw)) {
          const i = Math.round(d),
            j = Math.round(s * 1000),
            u = M.side > 0 ? 1.04 - s : s - 0.04,
            r = rayOf(c, u, 0.8),
            hl = Math.hypot(r[0], r[2]);
          const x = c.p[0] + (r[0] / hl) * d + 4 * (ih(i, j, 7801) - 0.5),
            z = c.p[2] + (r[2] / hl) * d + 4 * (ih(i, j, 7802) - 0.5);
          if (occ.has(oc(x, z)) || !mineAt(x, z)) continue;
          const y = gAt(x, z),
            h = 24 + 18 * ih(i, j, 7803);
          if (massAt(x, y, z, h) < 0.5 || S.slope(x, z, 3) > 1.5) continue;
          const sp = ih(i, j, 7804) < 0.6 ? 'spruce' : 'fir';
          if (
            plant(x, z, h, {
              sp,
              frame: true,
              min: 14,
              gain: 0.52,
              calm: 0.7,
              wide: 1.25,
              model: pickOf(HABIT[sp].full, ih(i, j, 7805)),
            })
          ) {
            n++;
            st.frame++;
          }
        }
    }
  //
  for (const c of sheets)
    if (c.shapes && K.fill > 0) {
      let n = 0;
      const b = c.shapes.box;
      for (let d = c.shapes.d[0] + 60; d < c.shapes.d[1] - 100 && n < 360 * K.fill; d += 6)
        for (let u = b[0]; u < 1.02; u += 6 / (d * 2 * c.tw)) {
          const i = Math.round(d),
            j = Math.round(u * 2000),
            r = rayOf(c, u, 0.8),
            hl = Math.hypot(r[0], r[2]);
          const x = c.p[0] + (r[0] / hl) * d + 4 * (ih(i, j, 7901) - 0.5),
            z = c.p[2] + (r[2] / hl) * d + 4 * (ih(i, j, 7902) - 0.5);
          if (occ.has(oc(x, z)) || !mineAt(x, z) || ih(i, j, 7903) > 0.3) continue;
          const y = gAt(x, z),
            h = 15 + 12 * ih(i, j, 7904),
            sh = shapeAt(x, y, z, h),
            L1 = sh.larch > 0.6;
          if (
            (!L1 && sh.deep < 0.6) ||
            sh.gap > 0.05 ||
            massAt(x, y, z, h) > 0.2 ||
            S.slope(x, z, 3) > 1.3 ||
            rockAt(x, z) > 0.5 ||
            (T.talusAt?.(x, z) || 0) > 0.1
          )
            continue;
          if (fields(x, y, z, h, o).rock > 0.05 || o.low > 0.3 || o.thin > 0.1) continue;
          const sp = L1 ? 'larch' : ih(i, j, 7905) < 0.65 ? 'spruce' : 'fir',
            H = HABIT[sp];
          if (
            plant(x, z, L1 ? h : h * 1.15, {
              sp,
              shaped: true,
              min: 12,
              gain: L1 ? 1.0 : 0.7,
              fade: L1 ? 0.1 : 0,
              calm: L1 ? 0.2 : 0.45,
              wide: L1 ? 1.02 : 1.08,
              model: pickOf(L1 ? (ih(i, j, 7907) < 0.5 ? H.slim : H.odd) : H.full, ih(i, j, 7906)),
            })
          ) {
            n++;
            st.added++;
          }
        }
    }
  //
  let w = 0;
  for (const t of trees) if (!gone.has(t)) trees[w++] = t;
  trees.length = w;
  for (const t of add) {
    trees.push(t);
    hold?.touch(t);
  }
  for (let k = 0; k < FN * FN; k++) if (fcnt[k]) FG.g[k] = clamp(Math.round((fsum[k] / fcnt[k]) * 128), 40, 250);
  FG.keep = [...earlyFar.values()]
    .filter((e) => e[2] > 3)
    .sort((a, b) => b[2] - a[2])
    .slice(0, 8)
    .map((e) => [Math.round(e[0] / e[2]), Math.round(e[1] / e[2]), 130]);
  if (ctx.forest) ctx.forest.cwkFar = FG;
  st.gone = gone.size;
  st.ms = Math.round(performance.now() - t0);
  return st;
}
