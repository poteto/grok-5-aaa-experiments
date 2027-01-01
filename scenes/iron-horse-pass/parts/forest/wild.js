import * as __forge from './forge-stable.js';
//
//
//
//
import { clamp, sat, mix, ss, ih, vn, rng, Field, blur } from './snoise.js';
import { SPECIES, crownOut, group } from './grow.js';
import { camera, keyAt } from './vista.js';
import { canopyMaps } from './canopylight.js';
import {
  landField,
  cohort,
  cohortFactor,
  closedForm,
  closeCanopy,
  swapScrub,
  gatherOld,
  hillDrifts,
  thicken,
} from './wildclose.js';
import { zones, gorgeStands, capLarch, canopyH, capH } from './wildgorge.js';
import { chasmClear } from './chasm-clear.js';
import { regroup, markDead } from './wildgroup.js';
import { shelfTrees } from './ascent/index.js';
import { chasmTrees } from './chasm-wild.js';

export const WILD = {
  max: 12000,
  fill: 0.6,
  reach: 24,
  reachMid: 50,
  promoFar: 850, //
  hillPromo: 1,
  crown: 0.4,
  tall: 0.98, //
  wide: 0.96,
  clump: 30,
  tone: 0.14,
  detail: 0.01,
  rock: 160,
  close: 1,
  closeMax: 2600,
  closeFore: 1.0,
  thick: 1,
  thickMax: 1800,
  gorge: 1,
  gorgeUp: 2350,
  gorgeDown: 1800,
  gorgeFar: 1050,
  corridor: 1.3,
  feather: 1,
  gorgeVar: 1,
  shy: 0.6,
  shyCull: 0.5,
  gorgeLarch: 0.03,
  gorgeSkip: 0,
  hillN: 2050,
  group: 1,
  groupSize: 24,
  groupMax: 20,
  vary: 1,
  bare: 1,
  seam: 0.34,
  holes: 0.02,
  regrow: 1, //
  scrub: 1, //
  larch: 0.15,
  larchMax: 0.75,
  hillLarch: 0.12,
  larchSoft: 0.45,
  old: 1,
  oldLarch: 0.7,
  oldMax: 0.8,
  cull: 1,
};

//
const ROCK = [-80, -44, 20, 60, -23, -3];

const SPI = { larch: 0, fir: 1, spruce: 2, pine: 3 };
const get = (f) => f().catch(() => null);

export async function wildPass(E, trees, H, ctx) {
  const P = (k, d) => {
    const v = +(ctx.param?.(k, d) ?? d);
    return Number.isFinite(v) ? v : d;
  };
  if (!P('wild', 1)) return null;
  if (!ctx.terrain?.valley) return null;
  const [SM, M, lib, shotsMod, grove, D] = await Promise.all([
    get(() => import('./seams.js')),
    get(() => import('./valley.js')),
    get(() => import('./trees/grove/library.js')),
    get(() => import('../../vista/stage.js')),
    get(() => import('./trees/grove/index.js')),
    get(() => import('../terrain/dress/plan.js')),
  ]);
  if (!M?.dressForest) return null;
  const O = { ...WILD };
  for (const k in O) O[k] = P('w_' + k, O[k]);
  const classes = new Set((lib?.LIBRARY || []).map((s) => s.sp + '/' + s.cls));
  classes.lib = lib?.LIBRARY || [];
  const shots = liveShots(shotsMod) || E.shots || [];
  E.wildLater = async (c2, api) => {
    E.wildLater = null;
    const c = c2 || ctx,
      Q = api.valley;
    if (!Q?.coverAt || !Q.shadeAt || !Q.fits) return null;
    const R = {
      D: D || {},
      Q,
      ground: Q.groundAt,
      cover: (x, z) => Q.coverAt(x, z),
      forest: (x, z) => Q.coverAt(x, z).forest,
      w: Q.weightAt,
      room: Q.roomAt,
      backing: Q.darkAt || (() => 0),
      backdrop: Q.backdropAt || (() => 0),
      larch: Q.larchAt || (() => 0),
      clear: Q.clearingAt || (() => 0),
      fillK: Q.params?.fill ?? 0.5,
    };
    let mine = null;
    if (grove?.chooser && P('trees', 1))
      try {
        mine = await grove.chooser(c);
      } catch {
        mine = null;
      }
    return enrich(E, trees, c, api, O, P, R, shots, classes, SM, mine);
  };
  __forge.wrap(ctx, E, O);
  return { deferred: true };
}

//
function liveShots(m) {
  const F = m?.FILM_SHOTS,
    cam = m?.filmCamera;
  if (!Array.isArray(F) || !F.length || typeof cam !== 'function') return null;
  const out = [];
  F.forEach((S, i) => {
    if (!Number.isFinite(S.t0) || !Number.isFinite(S.t1)) return;
    const keys = [],
      n = Math.max(4, Math.ceil((S.t1 - S.t0) / 0.5));
    for (let k = 0; k <= n; k++) {
      const t = S.t0 + 0.02 + ((S.t1 - S.t0 - 0.04) * k) / n;
      try {
        const c = cam(t);
        if (c?.position && c.target)
          keys.push({ t, p: Array.from(c.position), q: Array.from(c.target), fov: c.fovY || S.fov || 40 });
      } catch {}
    }
    if (keys.length) out.push({ i, t0: S.t0, t1: S.t1, keys });
  });
  return out.length ? out : null;
}

const n1 = (x, z, s, k) => vn(x / s + k * 3.7, z / s + k * 1.3, k) * 2;

function survey(list, n, half, cx, cz) {
  const N = new Field(n, half, 0, cx, cz),
    Hs = new Float32Array(n * n);
  for (const t of list) {
    if (!N.inside(t.x, t.z)) continue;
    const k = N.idx(t.x, t.z),
      w = t.skip ? 1.7 : 1;
    N.d[k] += w;
    Hs[k] += t.height * w;
  }
  const read = (A) => (x, z) => {
    N.d = A;
    return N.at(x, z);
  };
  const a = blur(N.d, n, 1),
    b = blur(N.d, n, 4),
    h = blur(Hs, n, 4),
    area = N.c * N.c;
  return { den: read(a.map((v) => v / area)), hm: read(h.map((v, k) => (b[k] > 1e-4 ? v / b[k] : 0))) };
}
const quantile = (a, q) => {
  if (!a.length) return 1e9;
  const s = Float32Array.from(a).sort();
  return s[clamp((q * s.length) | 0, 0, s.length - 1)];
};

//
const CL = { a: 0, b: 0, c: 0, d: 0, core: 0 };
function clump(x, z, size, seed) {
  const wx = (x + 0.35 * size * vn((x / size) * 1.3, (z / size) * 1.3, seed)) / size,
    wz = (z + 0.35 * size * vn((x / size) * 1.3 + 9, (z / size) * 1.3, seed + 5)) / size;
  const ci = Math.floor(wx),
    cj = Math.floor(wz);
  let b1 = 9,
    b2 = 9,
    bi = 0,
    bj = 0;
  for (let j = cj - 1; j <= cj + 1; j++)
    for (let i = ci - 1; i <= ci + 1; i++) {
      const ex = i + 0.1 + 0.8 * ih(i, j, seed) - wx,
        ez = j + 0.1 + 0.8 * ih(i, j, seed + 1) - wz,
        d = ex * ex + ez * ez;
      if (d < b1) {
        b2 = b1;
        b1 = d;
        bi = i;
        bj = j;
      } else if (d < b2) b2 = d;
    }
  CL.a = ih(bi, bj, seed + 2);
  CL.b = ih(bi, bj, seed + 3);
  CL.c = ih(bi, bj, seed + 4);
  CL.d = ih(bi, bj, seed + 6);
  CL.core = sat((Math.sqrt(b2) - Math.sqrt(b1)) * 1.7);
  return CL;
}

function enrich(E, trees, ctx, api, O, P, R, shots, classes, SM, draws) {
  const t0 = performance.now(),
    T = ctx.terrain,
    L = E.L,
    gH = R.ground,
    Q = rng(5150),
    D = R.D;
  const X = D.CROSS || { s0: L.TRESTLE?.sStart ?? -50, s1: L.TRESTLE?.sEnd ?? 200, river: 20 };
  const mid = L.trackPos((X.s0 + X.s1) / 2),
    cx = mid[0],
    cz = mid[2];
  const stats = { rulers: 0, rock: 0, culled: 0, added: 0, promoted: 0 };
  //
  let wideS = shots.filter((s) => s.t0 >= 15.9);
  if (!wideS.length) wideS = shots.slice(-3);
  if (!wideS.length) return null;
  const earlyS = shots.filter((s) => !wideS.includes(s));
  const cams = (s, us) => us.map((u) => camera(keyAt(s, u)));
  const closeS = wideS.length > 1 ? wideS[0] : null,
    endS = wideS.at(-1),
    midS = wideS.filter((s) => s !== closeS && s !== endS);
  const closeC = closeS ? cams(closeS, [0, 0.25, 0.5, 0.75, 1]) : [];
  const midC = midS.flatMap((s) => cams(s, [0.03, 0.5, 0.97]));
  const endC = cams(endS, [0.03, 0.2, 0.5, 0.8, 0.97]);
  const earlyC = earlyS.flatMap((s) => cams(s, [0.1, 0.9]));
  const allC = [...closeC, ...midC, ...endC];
  const px = (c, x, y, z, h, m = 1.1) => {
    const q = c.proj(x, y + h * 0.5, z);
    return q && Math.abs(q.x) < m && Math.abs(q.y) < m + 0.15 ? (h * 540) / c.th / q.w : 0;
  };
  //
  const GH = 2048,
    GN = 256,
    G = new Field(GN, GH);
  for (let k = 0; k < GN * GN; k++) G.d[k] = gH(G.cx(k), G.cz(k));
  const gAt = (x, z) => (Math.abs(x) < GH && Math.abs(z) < GH ? G.at(x, z) : gH(x, z));
  const hidden = (p, x, y, z, slack = 6) => {
    const dx = x - p[0],
      dy = y - p[1],
      dz = z - p[2],
      l = Math.hypot(dx, dz);
    if (l < 60) return false;
    for (let s = 30; s < l - 30; s += 12 + s * 0.03) {
      const u = s / l;
      if (gAt(p[0] + dx * u, p[2] + dz * u) > p[1] + dy * u + slack) return true;
    }
    return false;
  };
  const sun = L.SUN_DIR || [-0.65, 0.24, 0.72],
    shl = Math.hypot(sun[0], sun[2]) || 1,
    sx = sun[0] / shl,
    sz = sun[2] / shl,
    srise = sun[1] / shl;
  const sunMemo = new Map();
  const lit = (x, y, z) => {
    const k = (Math.floor(x / 24) + 4096) * 8192 + Math.floor(z / 24) + 4096;
    let v = sunMemo.get(k);
    if (v !== undefined) return v;
    v = 1;
    for (let s = 24; s < 2400; s += 16 + s * 0.12) {
      const o = gAt(x + sx * s, z + sz * s) - (y + 12 + srise * s);
      if (o > 0) {
        v = Math.min(v, sat(1 - o / 12));
        if (v <= 0) break;
      }
    }
    sunMemo.set(k, v);
    return v;
  };
  const grad = (x, z, e = 10) => [(gH(x + e, z) - gH(x - e, z)) / (2 * e), (gH(x, z + e) - gH(x, z - e)) / (2 * e)];
  const memo = new Map();
  const view = (x, y, z) => {
    const ci = Math.floor(x / 16),
      cj = Math.floor(z / 16),
      k = (ci + 4096) * 8192 + cj + 4096;
    let v = memo.get(k);
    if (v) return v;
    const mx = (ci + 0.5) * 16,
      mz = (cj + 0.5) * 16,
      my = gAt(mx, mz);
    const of = (list) => {
      let b = 0,
        cam = null;
      for (const c of list) {
        const s = px(c, mx, my, mz, 20, 1.2);
        if (s > b && !(O.cull && hidden(c.p, mx, my + 22, mz))) {
          b = s;
          cam = c;
        }
      }
      return [b, cam];
    };
    const [e, ce] = of(endC),
      [m, cm] = of(midC),
      [c, cc] = of(closeC);
    v = { e, m, c, cam: ce || cm || cc, any: Math.max(e, m, c) };
    memo.set(k, v);
    return v;
  };
  const SW = 320,
    SH = 180;
  const seenIn = (c, list) => {
    const Z = new Float32Array(SW * SH).fill(1e9),
      I = new Int32Array(SW * SH).fill(-1),
      rec = [];
    for (const t of list) {
      const q = c.proj(t.x, t.y + t.height * 0.5, t.z);
      if (!q || q.w > 2500 || Math.abs(q.x) > 1.05 || Math.abs(q.y) > 1.1 || (c.hid && c.hid(t.x, t.z))) continue;
      const hh = Math.max(0.5, ((t.height / c.th / q.w) * SH) / 4),
        hw = Math.max(0.7, hh * 0.36),
        X0 = ((q.x + 1) / 2) * SW,
        Y0 = ((q.y + 1) / 2) * SH,
        n = rec.length;
      const j0 = Math.max(0, Math.floor(Y0 - hh * 1.1)),
        j1 = Math.min(SH - 1, Math.floor(Y0 + hh * 0.8));
      let cnt = 0;
      for (let j = j0; j <= j1; j++) {
        const w = hw * (j > Y0 ? 1 - (0.6 * (j - Y0)) / hh : 1),
          i0 = Math.max(0, Math.floor(X0 - w)),
          i1 = Math.min(SW - 1, Math.floor(X0 + w));
        for (let i = i0; i <= i1; i++) {
          cnt++;
          const k = j * SW + i;
          if (q.w < Z[k]) {
            Z[k] = q.w;
            I[k] = n;
          }
        }
      }
      rec.push({ t, q, cnt, v: 0 });
    }
    for (let k = 0; k < I.length; k++) if (I[k] >= 0) rec[I[k]].v++;
    const out = new Map();
    for (const r of rec)
      if (r.v > 0)
        out.set(r.t, { a: r.v, v: Math.min(1, (2 * r.v) / Math.max(1, r.cnt)), x: r.q.x, y: r.q.y, w: r.q.w });
    return out;
  };
  const seenC = [endC[1], endC[3], ...(midC.length ? [midC[1]] : [])];
  for (const c of [...seenC, endC[2]]) {
    const M = new Map();
    c.hid = (x, z) => {
      const i = Math.floor(x / 20),
        j = Math.floor(z / 20),
        k = (i + 4096) * 8192 + j + 4096;
      let v = M.get(k);
      if (v === undefined) {
        const mx = i * 20 + 10,
          mz = j * 20 + 10;
        v = hidden(c.p, mx, gAt(mx, mz) + 16, mz, 4);
        M.set(k, v);
      }
      return v;
    };
  }
  //
  let nid = 0;
  const rulers = [];
  for (const t of trees) {
    if (t.id > nid) nid = t.id;
    if (t.dress && !t.skip && (t.ruler || t.kind === 'ruler' || (t.seat && !t.kind && t.height > 22))) {
      t.ruler = true;
      rulers.push(t);
    }
  }
  nid += 1000;
  stats.rulers = rulers.length;
  const gone = new Set(),
    add = [];
  const setH = (t, h) => {
    const k = h / t.height;
    t.height = h;
    t.radius = (t.radius || h * 0.15) * k;
    if (t.h0) t.h0 *= k;
  };
  const room = (x, y, z) => R.room(x, y, z);
  const fits = (x, y, z, h) => R.Q.fits(x, y, z, h);
  const earlySees = (x, y, z, h, lim = 60) => {
    for (const c of earlyC) if (px(c, x, y, z, h) > lim) return true;
    return false;
  };
  //
  const rockKeep0 = clearRock();
  const front0 = L.trainFrontS || ((t) => -130 + 7 * t);
  const sight = closeC.map((c) => {
    const rock = [],
      train = [],
      f = front0(c.t);
    for (let x = ROCK[0]; x <= ROCK[1]; x += 6)
      for (let z = ROCK[2]; z <= ROCK[3]; z += 6) {
        const q = c.proj(x, clamp(gH(x, z), ROCK[4], ROCK[5]), z);
        if (q && Math.abs(q.x) < 1.1 && Math.abs(q.y) < 1.1) rock.push(q);
      }
    for (let b = -6; b <= 110; b += 8) {
      const p = L.trackAt(f - b, 0, 2.5),
        q = c.proj(p[0], p[1], p[2]);
      if (q && Math.abs(q.x) < 1.2) train.push(q);
    }
    return { c, rock, train };
  });
  const inSight = (t) => {
    for (const S of sight) {
      const c = S.c,
        q = c.proj(t.x, t.y + t.height * 0.5, t.z);
      if (!q || q.w > 250 || Math.abs(q.x) > 1.3) continue;
      const hh = (t.height * 0.5) / c.th / q.w,
        hw = (t.height * 0.18 + 1) / c.tw / q.w;
      for (const p of S.rock)
        if (q.w < p.w + 4 && Math.abs(q.x - p.x) < hw + 0.06 && Math.abs(q.y - p.y) < hh + 0.08) return true;
      for (const p of S.train)
        if (q.w < p.w && Math.abs(q.x - p.x) < hw + 0.05 && Math.abs(q.y - p.y) < hh + 0.1) return true;
    }
    return false;
  };
  const rockKeep = (t) =>
    O.rock > 0 &&
    ((t.x > ROCK[0] - 6 &&
      t.x < ROCK[1] + 6 &&
      t.z > ROCK[2] - 6 &&
      t.z < ROCK[3] + 6 &&
      t.y < ROCK[5] + 1 &&
      t.y > -35) ||
      inSight(t) ||
      rockKeep0(t));
  function clearRock() {
    if (!closeC.length || O.rock <= 0) return () => false;
    const NW = 48,
      NH = 27,
      masks = [];
    for (const c of closeC) {
      const M = new Float32Array(NW * NH);
      for (let j = 0; j < NH; j++)
        for (let i = 0; i < NW; i++) {
          const a = (((i + 0.5) / NW) * 2 - 1) * c.tw,
            b = (((j + 0.5) / NH) * 2 - 1) * c.th;
          let dx = c.f[0] + c.r[0] * a + c.u[0] * b,
            dy = c.f[1] + c.u[1] * b,
            dz = c.f[2] + c.r[2] * a + c.u[2] * b;
          const l = Math.hypot(dx, dy, dz);
          dx /= l;
          dy /= l;
          dz /= l;
          for (let s = 3; s < O.rock; s += 1.5 + s * 0.03) {
            const x = c.p[0] + dx * s,
              y = c.p[1] + dy * s,
              z = c.p[2] + dz * s,
              g = gH(x, z);
            if (y > g) continue;
            const [gx, gz] = grad(x, z, 4),
              sl = Math.hypot(gx, gz),
              cv = R.cover(x, z);
            const claim = T.rockClaim ? T.rockClaim(x, z) || 0 : 0;
            if (
              claim > 0.2 ||
              sl > 0.9 ||
              cv.rock > 0.5 ||
              (D.faceAt && D.faceAt(x, z) > 0.5 && sl > 0.5) ||
              (s < 60 && sl > 0.6)
            )
              M[j * NW + i] = s / l;
            break;
          }
        }
      const E2 = new Float32Array(NW * NH);
      for (let j = 0; j < NH; j++)
        for (let i = 0; i < NW; i++) {
          let m = 0;
          for (let b = -1; b <= 1; b++)
            for (let a = -1; a <= 1; a++) {
              const ii = i + a,
                jj = j + b;
              if (ii >= 0 && jj >= 0 && ii < NW && jj < NH) m = Math.max(m, M[jj * NW + ii]);
            }
          E2[j * NW + i] = m;
        }
      masks.push({ c, M: E2 });
    }
    return (t) => {
      for (const { c, M } of masks) {
        if ((t.x - c.p[0]) ** 2 + (t.z - c.p[2]) ** 2 > (O.rock + 40) ** 2) continue;
        for (const u of [0.15, 0.5, 0.9]) {
          const q = c.proj(t.x, t.y + t.height * u, t.z);
          if (!q || Math.abs(q.x) >= 1 || Math.abs(q.y) >= 1) continue;
          const m = M[((((q.y + 1) / 2) * NH) | 0) * NW + ((((q.x + 1) / 2) * NW) | 0)];
          if (m > 0 && q.w < m + 8) return true;
        }
      }
      return false;
    };
  }
  for (const t of trees) {
    if (t.hero || t.framing || t.skip) continue;
    if (!rockKeep(t)) continue;
    if (!t.dress && (t.seat || earlySees(t.x, t.y, t.z, t.height, 100) || (draws && !draws(t)))) continue;
    gone.add(t);
    stats.rock++;
  }
  const nearClose = (x, z, r = 160) => {
    for (const c of closeC) {
      if ((x - c.p[0]) ** 2 + (z - c.p[2]) ** 2 > r * r) continue;
      const q = c.proj(x, gAt(x, z) + 10, z);
      if (q && Math.abs(q.x) < 1.3 && q.y > -1.4 && q.y < 1.3) return true;
    }
    return false;
  };
  const gorgeAt = (x, z) => R.Q.shadeAt(x, z);
  const shyM = new Map();
  const closeSees = (x, y, z) => {
    const i = Math.floor(x / 12),
      j = Math.floor(z / 12),
      k = (i + 4096) * 8192 + j + 4096;
    let v = shyM.get(k);
    if (v !== undefined) return v;
    v = 0;
    const mx = i * 12 + 6,
      mz = j * 12 + 6,
      my = gH(mx, mz) + 14;
    for (const c of closeC) {
      const q = c.proj(mx, my, mz);
      if (!q || Math.abs(q.x) > 1.05 || Math.abs(q.y) > 1.1) continue;
      const dx = mx - c.p[0],
        dy = my - c.p[1],
        dz = mz - c.p[2],
        l = Math.hypot(dx, dz);
      let hid = false;
      for (let s = 10; s < l - 10; s += 6 + s * 0.03) {
        const u = s / l;
        if (gH(c.p[0] + dx * u, c.p[2] + dz * u) > c.p[1] + dy * u + 2) {
          hid = true;
          break;
        }
      }
      if (!hid) {
        v = 1;
        break;
      }
    }
    shyM.set(k, v);
    return v;
  };
  const Z = zones(D, L, X, O, gH),
    onFloor = Z && O.gorge > 0 ? Z.floor : () => 0;
  if (Z && O.gorge > 0) {
    const bd = R.backdrop;
    R.backdrop = (x, z) => {
      const b = bd(x, z);
      return b > 0 ? b * (1 - onFloor(x, gAt(x, z), z)) : 0;
    };
  }
  let spare = 1;
  if (Z) {
    spare = clamp((Z.hill.n - Z.count(Z.hill, trees)) / 1000, 0, 1.4);
    stats.spare = +spare.toFixed(2);
  }
  const foot = ctx.works?.footprintAt,
    onWorks = (x, z) =>
      typeof foot === 'function' && Math.abs(x - cx) < 700 && Math.abs(z - cz) < 700 && (foot(x, z) || 0) > 0.1;
  //
  const hueOf = (sp, x, y, z, q) =>
    sp ? q : clamp(0.47 + clamp(y / 150, -1, 3) * 0.03 + 0.1 * vn(x / 60, z / 60, 55) + 0.3 * (q - 0.5), 0.08, 0.95);
  const mk = (o, x, y, z, h, cam) => {
    const q = Q(),
      q2 = Q(),
      q3 = Q(),
      sp = SPI[o.species],
      v = 0.88 + 0.2 * q3;
    const t = {
      x,
      y: y - 0.4,
      z,
      id: ++nid,
      species: o.species,
      age: clamp(0.25 + h / 40 + 0.2 * (q3 - 0.5), 0.1, 1),
      height: h,
      yaw: q * 6.2832,
      tint: [v, v, v],
      hue: hueOf(sp, x, y, z, q2),
      vigor: 0.8,
      crowd: clamp((o.crowd ?? 0.6) + 0.1, 0.2, 0.95),
      form: q2 < 0.03 ? 'sparse' : 'normal',
      hero: false,
      radius: crownOut(sp, h, 0.4),
      openYaw: q * 6.2832,
      edge: o.edge ?? 0.1,
      s2: 1,
      s2face: cam ? cam.az : (o.s2face ?? endC[2].az),
      second: true,
      lean: 0.01 + 0.05 * q2 * q2,
      leanYaw: q3 * 6.2832,
      s2w: o.s2w || 0,
      dress: 1,
    };
    const f = gorgeAt(x, z);
    if (f > 0.02) t.fill = f * R.fillK * (sp ? 1 : 0.6);
    return t;
  };
  let near = [];
  const far = [],
    promo = [];
  const hill = (x, z) => (D.hillAt ? D.hillAt(x, z) : 0);
  const foreQ = D.foreAt ? (x, z) => D.foreAt(x, z) : () => 0;
  for (const t of trees) {
    if (gone.has(t) || !t.dress || t.scrub || t.seat || t.kind || t.ruler || SPI[t.species] === undefined) continue;
    if (t.skip) {
      if (Math.abs(t.x - cx) > 1500 || Math.abs(t.z - cz) > 1500) continue;
      if (O.reach > 0 && t.height > 10) {
        let de = 1e9;
        for (const c of endC) de = Math.min(de, Math.hypot(t.x - c.p[0], t.y - c.p[1], t.z - c.p[2]));
        if (de < O.promoFar * (0.92 + 0.12 * ih(t.id, 23, 5))) {
          const v = view(t.x, t.y, t.z),
            j = 0.85 + 0.3 * ih(t.id, 21, 5) + 0.25 * vn(t.x / 60, t.z / 60, 71),
            s = t.height / 20;
          let pr =
            Math.max((v.e * s) / O.reach, (v.m * s) / O.reachMid) *
            (1 - 0.48 * ss(380, 650, Math.hypot(t.x - cx, t.z - cz)) * (t.species === 'larch' ? 1 : 0.75));
          if (
            O.hillPromo > 0 &&
            v.e > 24 &&
            hill(t.x, t.z) > 0.3 &&
            (gorgeAt(t.x, t.z) < 0.3 || onFloor(t.x, t.y, t.z) > 0.5)
          )
            pr = Math.max(pr, 1.6 * O.hillPromo);
          if (pr > j && !(R.backdrop(t.x, t.z) > 0.3)) {
            promo.push({ t, pr: pr / j, v });
            continue;
          }
        }
      }
      far.push(t);
      continue;
    }
    if (rulers.some((r) => Math.abs(r.x - t.x) < 7 && Math.abs(r.z - t.z) < 7) || R.w(t.x, t.z) < 0.4) continue;
    const v = view(t.x, t.y, t.z);
    if (O.cull && v.any <= 0 && !earlySees(t.x, t.y, t.z, t.height, 1)) {
      gone.add(t);
      stats.culled++;
      continue;
    }
    near.push(t);
  }
  const closeW = (v) => Math.max(ss(70, 110, v.m), 0.8 * ss(38, 60, v.e));
  const fillK = (t, v) => {
    if (onFloor(t.x, t.y, t.z) > 0.5) return 0;
    const hl = hill(t.x, t.z),
      k = O.fill * spare * (1 + 0.1 * hl),
      fk = Math.max(ss(80, 120, v.m) * (1 - 0.8 * hl), foreQ(t.x, t.z));
    if (fk <= 0) return k;
    const F = clump(t.x, t.z, 24, 2100);
    return mix(
      k,
      k * (F.a >= 0.25 && F.a < 0.47 ? 0.5 : F.a >= 0.47 && F.a < 0.67 ? 0.25 : 0.08) * ss(0.2, 0.7, F.core),
      fk,
    );
  };
  const byEye = (x, y, z, h) => {
    for (const e of allC) if ((x - e.p[0]) ** 2 + (z - e.p[2]) ** 2 < 1600 && y + h > e.p[1] - 20) return true;
    return false;
  };
  const occ = new Map(),
    ok8 = (i, j) => (i + 4096) * 8192 + j + 4096;
  const take = (t) => {
    const k = ok8(Math.floor(t.x / 8), Math.floor(t.z / 8));
    let l = occ.get(k);
    if (!l) occ.set(k, (l = []));
    l.push(t);
  };
  const crowded = (x, z, h, sp = 1) => {
    const i = Math.floor(x / 8),
      j = Math.floor(z / 8);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (const o of occ.get(ok8(i + a, j + b)) || []) {
          const r = Math.min(sp > 1 ? 7 : 4.5, sp * 0.31 * O.crown * 0.5 * (h + o.height));
          if ((o.x - x) ** 2 + (o.z - z) ** 2 < r * r) return true;
        }
    return false;
  };
  for (const t of near) if (t.height > 8) take(t);
  const openQ = (x, z) => R.clear(x, z) > 0.4 || (R.Q.densityAt && R.Q.densityAt(x, z) < 0.35);
  const fill = (o, k, v, into) => {
    if (k <= 0.02 || o.height < 9 || nearClose(o.x, o.z) || openQ(o.x, o.z)) return;
    const f = R.forest(o.x, o.z),
      f0 = hill(o.x, o.z) > 0.3 || v.m > 100 ? 0.2 : 0.35;
    if (f < f0) return;
    if (gorgeAt(o.x, o.z) > 0.3 || R.backdrop(o.x, o.z) > 0.3) return;
    const n = Math.floor(k * ss(f0 - 0.05, f0 + 0.35, f) * (0.8 + 0.4 * group(o.x, o.z)) + Q());
    for (let i = 0; i < n; i++) {
      const a = Q() * 6.2832,
        r = Math.max(2.8, O.crown * o.height * (0.4 + 0.45 * Q())),
        x = o.x + Math.cos(a) * r,
        z = o.z + Math.sin(a) * r,
        q = Q(),
        q2 = Q();
      if (R.forest(x, z) < f0 - 0.05 || openQ(x, z)) continue;
      const y = gH(x, z);
      if (Math.abs(y - o.y) > 4 + r) continue;
      let h = Math.min(34, o.height * (q < 0.25 ? 0.55 + 0.8 * q : 0.82 + 0.2 * q2));
      if (crowded(x, z, h) || !fits(x, y, z, h) || byEye(x, y, z, h)) continue;
      h = Math.min(h, Math.max(6, room(x, y, z)));
      const t = mk(o, x, y, z, h, v.cam);
      if (o.species !== 'larch' && q2 < 0.2) t.species = q < 0.5 ? 'fir' : 'spruce';
      into.push(t);
      take(t);
    }
  };
  const extra = [];
  const pre = [...near, ...promo.map((p) => p.t)],
    shows = new Map();
  for (const c of seenC) for (const [t, s] of seenIn(c, pre)) shows.set(t, Math.max(shows.get(t) || 0, s.v));
  if (O.cull) {
    const any = new Set(shows.keys());
    for (const c of [endC[0], endC[2], endC[4], ...midC.filter((_, i) => i !== 1), closeC[0], closeC[2], closeC[4]])
      if (c) for (const t of seenIn(c, pre).keys()) any.add(t);
    const framed = (t) =>
      allC.some((c) => {
        const q = c.proj(t.x, t.y + t.height * 0.5, t.z);
        return q && Math.abs(q.x) < 0.95 && Math.abs(q.y) < 0.95;
      });
    near = near.filter((t) => {
      if (
        any.has(t) ||
        !framed(t) ||
        ih(t.id, 51, 9) < (hill(t.x, t.z) > 0.3 ? 0.3 : 0.8) ||
        earlySees(t.x, t.y, t.z, t.height, 1)
      )
        return true;
      gone.add(t);
      stats.culled++;
      return false;
    });
    {
      let w = 0;
      for (const p of promo) {
        if (shows.has(p.t) || any.has(p.t) || p.pr >= 3) promo[w++] = p;
        else far.push(p.t);
      }
      promo.length = w;
    }
  }
  const showK = (t) => 0.4 + 1.2 * (shows.get(t) || 0);
  for (const t of near) {
    const v = view(t.x, t.y, t.z);
    fill(t, fillK(t, v) * showK(t), v, extra);
  }
  for (const p of promo) p.pr *= 0.6 + 0.5 * (shows.get(p.t) || 0);
  stats.added = extra.length;
  promo.sort((a, b) => b.pr - a.pr);
  let budget = O.max - near.length - extra.length;
  for (const p of promo) take(p.t);
  for (const { t: o, v } of promo) {
    if (budget <= 0) {
      far.push(o);
      continue;
    }
    const y = gH(o.x, o.z);
    if (nearClose(o.x, o.z) || !fits(o.x, y, o.z, o.height)) {
      far.push(o);
      continue;
    }
    gone.add(o);
    const t = mk(o, o.x, y, o.z, o.height, v.cam);
    t.hue = o.hue;
    t.edge = 0.1;
    t.s2w = hill(o.x, o.z) > 0.3 ? 0.3 : 0.6;
    extra.push(t);
    stats.promoted++;
    budget--;
    const n0 = extra.length;
    fill(t, fillK(t, v) * 1.1 * showK(o), v, extra);
    budget -= extra.length - n0;
    stats.added += extra.length - n0;
  }
  for (const t of extra) {
    near.push(t);
    add.push(t);
  }
  //
  const around = far;
  const SN = survey([...near, ...around], 384, 1536, cx, cz);
  const full = Math.max(
    0.02,
    quantile(
      near.filter((_, i) => i % 7 === 0).map((t) => SN.den(t.x, t.z)),
      0.7,
    ),
  );
  const info = near.map((t) => {
    const f = R.forest(t.x, t.z),
      den = SN.den(t.x, t.z);
    return { t, f, den, closed: ss(0.35, 0.7, f) * ss(0.3, 0.6, den / full), v: view(t.x, t.y, t.z) };
  });
  //
  const guards = [...endC, ...midC]
    .filter((_, i) => i % 2 === 0 || i === 1)
    .map((c) => {
      const pts = [];
      for (let s = X.s0; s <= X.s1; s += 15) {
        const p = L.trackAt(s, 0, 0),
          q = c.proj(p[0], p[1], p[2]);
        if (q && Math.abs(q.x) < 1.3) {
          const g = c.proj(p[0], gH(p[0], p[2]), p[2]);
          pts.push({ x: q.x, y: q.y, b: g ? g.y : q.y - 0.3, w: q.w });
        }
      }
      return { c, pts };
    });
  const guard = (x, y, z) => {
    let g = 0;
    for (const G1 of guards) {
      const q = G1.c.proj(x, y + 14, z);
      if (!q || Math.abs(q.x) > 1.2 || Math.abs(q.y) > 1.2) continue;
      for (const p of G1.pts)
        if (q.w > p.w && Math.abs(q.x - p.x) < 0.06 && q.y < p.y + 0.04 && q.y > p.b) {
          g = Math.max(g, 0.6);
          break;
        }
    }
    return g;
  };
  const trackD = (t) => (Math.abs(t.x) < 900 && Math.abs(t.z) < 900 ? E.line(t.x, t.z).d : 999);
  const lineD = (t) => {
    if (Math.abs(t.x) > 900 || Math.abs(t.z) > 900) return 999;
    const l = E.line(t.x, t.z);
    return l.y - t.y > 40 ? 999 : l.d;
  };
  const cEnd = endC[1],
    cEnd2 = endC[3];
  const mouth = L.trackPos(X.portal ?? X.s1 + 40),
    mouthD = (x, z) => Math.hypot(x - mouth[0], z - mouth[2]);
  const leftSide = (t) =>
    !!draws && O.old > 0 && O.oldLarch > 0 && (D.alongS ? D.alongS(t.x, t.z) : t.x) < (X.river ?? 20) - 20;
  //
  function lineK(x, z) {
    if (Math.abs(x) > 900 || Math.abs(z) > 900) return 0;
    const l = E.line(x, z);
    return Math.max(
      (1 - ss(40, 110, l.d)) *
        ss(X.s0 - 80, X.s0 - 20, l.s) *
        (1 - ss((X.portal ?? X.s1) + 20, (X.portal ?? X.s1) + 80, l.s)),
      1 - ss(50, 120, Math.hypot(x - mouth[0], z - mouth[2])),
    );
  }
  const byLine = (x, y, z, h, ref) => {
    const k = lineK(x, z);
    return k > 0 ? mix(h, Math.min(h * 0.95, ref * 0.95), k) : h;
  };
  for (const o of info) {
    const t = o.t,
      x = t.x,
      z = t.z,
      u = Q(),
      u2 = Q();
    Q();
    o.edge = 0;
    o.ox = 0;
    o.oz = 0;
    const k = clump(x, z, O.clump, 700);
    o.ka = k.a;
    o.kb = k.b;
    o.kc = k.c;
    o.kd = k.d;
    o.core = k.core;
    o.hl = hill(x, z);
    o.cw = closeW(o.v) * (1 - sat(2 * R.backdrop(x, z)));
    o.fl = onFloor(x, t.y, z);
    if (o.fl > 0.5) {
      const k = clump(x * 1.6, z * 0.7, 22, 5100),
        rm = room(x, t.y, z);
      let h = canopyH(ih(t.id, 63, 8), u2) * (0.94 + 0.12 * k.a);
      if (t.height < 9 && u < 0.4) {
        h = Math.max(t.height, 7 + 5 * u2);
        o.low = true;
      }
      if (h > t.height) h = Math.max(t.height, Math.min(h, rm));
      if (O.shy > 0 && closeSees(x, t.y, z)) {
        h = Math.min(h, t.height * 0.92);
        o.shy = 1;
      }
      setH(t, h);
      o.fore = 0;
      o.yg = 0;
      o.rel = 0;
      o.cw = 0.6;
      o.closed = 0.8;
      o.layer = o.low ? 2 : 1;
      continue;
    }
    if (t.height < 11 && !(o.cw > 0.5 && t.height > 6.5)) {
      o.young = true;
      continue;
    }
    const hm = SN.hm(x, z) || t.height,
      rm = room(x, t.y, z) - 1;
    let ox = 0,
      oz = 0;
    for (let a = 0; a < 6; a++) {
      const ex = Math.cos(a * 1.0472),
        ez = Math.sin(a * 1.0472),
        d = Math.min(1.5, SN.den(x + ex * 16, z + ez * 16) / full);
      ox -= ex * d;
      oz -= ez * d;
    }
    const ol = Math.hypot(ox, oz);
    const fore = ss(90, 130, o.v.m) * (1 - o.hl);
    let edge = sat((ol - 0.7) / 1.4) * (1 - 0.3 * o.hl) * (1 - 0.6 * fore);
    o.fore = fore;
    if (ol > 1e-4) {
      ox /= ol;
      oz /= ol;
    }
    const F = cohort(clump, x, t.y, z);
    o.fk = F.kind;
    const typ = R.Q.heightAt ? R.Q.heightAt(x, z) : hm,
      base = clamp(mix(mix(t.height, hm, 0.5), typ, 0.6), 9, 26);
    let sky = 0;
    if (midC.length && o.v.m > 70) {
      const q = midC[1].proj(x, t.y, z);
      if (q) sky = ss(70, 110, o.v.m) * (vn(q.x * 4.5, q.w / 160, 2201) * 1.3 + 0.5 * vn(q.x * 11, q.w / 90, 2202));
    }
    o.edge = edge * 0.6;
    o.ox = ox;
    o.oz = oz;
    o.yg = F.kind >= 3 ? 0.6 : 0;
    o.rel = clamp(1.6 * (F.a - 0.5), -1, 1);
    const w = Math.max(o.cw, 0.75 * o.hl, 0.5);
    let h = mix(
      t.height * (0.92 + 0.12 * u2),
      base * O.tall * cohortFactor(F, ih(t.id, 63, 8), ih(t.id, 64, 8)) * (1 + 0.12 * clamp(sky, -1.2, 1.2)),
      w,
    );
    const fq = Math.max(fore, foreQ(x, z));
    if (fq > 0) h = mix(h, Math.max(h, t.height * (0.84 + 0.18 * o.ka) * (0.94 + 0.1 * u2)), fq);
    if (o.edge > 0.05 && u < 0.5) h *= mix(1, 0.7 + 0.25 * u2, o.edge);
    const cap = mix(26, 24, o.hl);
    h = h > cap ? cap + (h - cap) * 0.35 : h;
    h = clamp(h, 5, 30);
    const lk = lineK(x, z);
    if (lk > 0) h = mix(h, Math.min(h * 0.96, Math.max(t.height, Math.min(typ, t.height * 1.1)) * 0.98), lk);
    const bq = sat(2 * R.backdrop(x, z));
    if (bq > 0) h = mix(h, t.height, bq);
    if (h > t.height) h = Math.max(t.height, Math.min(h, rm));
    setH(t, capH(h, 26));
    o.layer = h < base * 0.75 ? 2 : 1;
  }
  //
  const setSp = (t, sp) => {
    const o = SPI[t.species];
    if (o === sp) return;
    t.radius *= crownOut(sp, t.height, 0.45) / crownOut(o, t.height, 0.45);
    t.species = SPECIES[sp];
    t.hue = hueOf(sp, t.x, t.y, t.z, ih(t.id, 8, 99));
    if (!sp) delete t.specimen;
    if (t.fill) t.fill *= sp ? 1 / 0.6 : 0.6;
  };
  const toConifer = (t) => {
    if (t.species !== 'larch') return;
    const c = R.cover(t.x, t.z),
      r = (ih(t.id, 9, 99) + 0.5 * ih((t.x / 30) | 0, (t.z / 30) | 0, 77)) % 1;
    setSp(t, c.stature < 0.72 && r < 0.35 ? 3 : r < 0.45 + 0.4 * (c.moist - 0.5) ? 2 : 1);
  };
  const live = info;
  {
    const inLive = new Set(live.map((o) => o.t)),
      others = trees.filter(
        (t) => !inLive.has(t) && !gone.has(t) && !t.scrub && Math.abs(t.x - cx) < 760 && Math.abs(t.z - cz) < 760,
      );
    const allowed = (x, y, z, h) =>
      !byEye(x, y, z, h) &&
      !onWorks(x, z) &&
      !nearClose(x, z) &&
      !rulers.some((r) => Math.abs(r.x - x) < 5 && Math.abs(r.z - z) < 5);
    const ZW = 240,
      ZH = 135,
      bufs = [endC[1], endC[2], endC[3], ...(midC.length ? [midC[1]] : [])].map((c) => {
        const Z = new Float32Array(ZW * ZH).fill(1e9);
        for (const t of [...inLive, ...others]) {
          const q = c.proj(t.x, t.y + t.height * 0.5, t.z);
          if (!q || q.w > 1500 || Math.abs(q.x) > 1.1 || Math.abs(q.y) > 1.2) continue;
          const hh = ((t.height / c.th / q.w) * ZH) / 4,
            hw = hh * 0.22,
            X0 = ((q.x + 1) / 2) * ZW,
            Y0 = ((q.y + 1) / 2) * ZH;
          for (let j = Math.max(0, Math.floor(Y0 - hh)); j <= Math.min(ZH - 1, Math.floor(Y0 + hh * 0.2)); j++)
            for (let i = Math.max(0, Math.floor(X0 - hw)); i <= Math.min(ZW - 1, Math.floor(X0 + hw)); i++) {
              const k = j * ZW + i;
              if (q.w < Z[k]) Z[k] = q.w;
            }
        }
        return { c, Z };
      });
    const shows = (x, z) => {
      const y = gH(x, z) + 7;
      let s = 0;
      for (const { c, Z } of bufs) {
        const q = c.proj(x, y, z);
        if (!q || Math.abs(q.x) >= 1 || Math.abs(q.y) >= 1) continue;
        const k = ((((q.y + 1) / 2) * ZH) | 0) * ZW + ((((q.x + 1) / 2) * ZW) | 0);
        if (q.w < Z[k] + 8) s += c === midC[1] ? 0.4 : 0.6;
      }
      return Math.min(1.2, s);
    };
    for (const a of gorgeStands({
      O,
      Z,
      D,
      R,
      standing: [...inLive, ...others],
      gH,
      view,
      fits,
      room,
      mk,
      clump,
      allowed,
      stats,
      seen: (x, y, z) => {
        const v = view(x, y, z);
        if (v.m <= 0 && v.e <= 0) return -1;
        return (v.m > 0 ? 0.6 : 0) + 0.3 * shows(x, z) + (v.e > 0 ? 0.3 : 0) - 0.6 * O.shy * closeSees(x, y, z);
      },
      shy: (x, y, z) => O.shy > 0 && closeSees(x, y, z) > 0 && ih(x * 7, z * 7, 77) < O.shy,
    })) {
      const t = a.t,
        k = clump(t.x, t.z, O.clump, 700);
      add.push(t);
      live.push({
        t,
        f: 0.8,
        den: full,
        closed: 0.8,
        v: a.v,
        edge: 0,
        ox: 0,
        oz: 0,
        ka: k.a,
        kb: k.b,
        kc: k.c,
        kd: k.d,
        core: k.core,
        hl: hill(t.x, t.z),
        cw: 0.6,
        fore: 0,
        yg: 0,
        rel: 0,
        layer: a.low ? 2 : 1,
        low: a.low,
        fl: 1,
      });
    }
    const O2 = { ...O, closeMax: O.closeMax * spare, thickMax: O.thickMax * spare };
    for (const a of closeCanopy({
      O: O2,
      onFloor,
      live,
      others,
      R,
      gH,
      view,
      hill,
      foreQ,
      gorgeAt,
      fits,
      room,
      mk,
      clump,
      allowed,
      byLine,
      stats,
      cx,
      cz,
      shows,
    })) {
      const t = a.t,
        k = { ...clump(t.x, t.z, O.clump, 700) },
        den = SN.den(t.x, t.z);
      add.push(t);
      live.push({
        t,
        f: a.f,
        den,
        closed: a.reg ? 0.3 : 0.8,
        v: a.v,
        edge: 0,
        ox: 0,
        oz: 0,
        ka: k.a,
        kb: k.b,
        kc: k.c,
        kd: k.d,
        core: k.core,
        hl: a.hl,
        cw: Math.max(0.6, closeW(a.v)),
        fore: ss(90, 130, a.v.m) * (1 - a.hl),
        yg: a.reg ? 1 : 0,
        rel: 0,
        layer: a.low || a.reg ? 2 : 1,
        low: a.low,
        reg: a.reg,
      });
    }
    for (const a of thicken({
      O: O2,
      onFloor,
      live,
      others,
      R,
      D,
      gH,
      gAt,
      view,
      hill,
      foreQ,
      gorgeAt,
      fits,
      room,
      mk,
      clump,
      allowed,
      byLine,
      stats,
      cx,
      cz,
      midC,
    })) {
      const t = a.t,
        k = clump(t.x, t.z, O.clump, 700);
      add.push(t);
      live.push({
        t,
        f: a.f,
        den: full,
        closed: 0.7,
        v: a.v,
        edge: 0,
        ox: 0,
        oz: 0,
        ka: k.a,
        kb: k.b,
        kc: k.c,
        kd: k.d,
        core: k.core,
        hl: a.hl,
        cw: 0.6,
        fore: 0,
        yg: 0,
        rel: 0,
        layer: a.low ? 2 : 1,
        low: a.low,
        thick: true,
      });
    }
    swapScrub({
      O,
      onFloor,
      trees,
      gone,
      add,
      R,
      gH,
      view,
      fits,
      room,
      mk,
      nearClose: (x, z) => nearClose(x, z) || (O.shy > 0 && closeSees(x, 0, z) > 0),
      byEye,
      classes,
      stats,
      hill,
    });
  }
  const size = (t) => {
    let b = 0;
    for (const c of allC) b = Math.max(b, px(c, t.x, t.y, t.z, t.height, 1.05));
    return b;
  };
  const groups = regroup({
    O,
    live,
    gH,
    fits,
    room,
    setH,
    gone,
    stats,
    capH,
    clump,
    open: (g) => {
      const v = g.m[0].v,
        s = Math.max(v.e, 0.5 * v.m);
      if (s < 25 || v.c > 120 || lineK(g.x, g.z) > 0.5) return 0;
      return 0.3 + 0.7 * lit(g.x, g.y, g.z) + 0.5 * ss(30, 70, s);
    },
    ok: (x, y, z, h) =>
      !byEye(x, y, z, h) && !onWorks(x, z) && !rulers.some((r) => Math.abs(r.x - x) < 5 && Math.abs(r.z - z) < 5),
    hold: (o) => o.v.any < 20 || R.backdrop(o.t.x, o.t.z) > 0.3,
  });
  if (groups) {
    let n = 0;
    for (const o of live) if (!gone.has(o.t)) live[n++] = o;
    live.length = n;
  }
  if (O.larch > 0) {
    const LQ = new Field(128, 768, 0, cx, cz);
    for (let k = 0; k < LQ.d.length; k++) LQ.d[k] = R.larch(LQ.cx(k), LQ.cz(k));
    LQ.d = blur(LQ.d, 128, 3);
    const hint = (x, z) => (LQ.inside(x, z) ? sat(2.2 * LQ.at(x, z)) : 0);
    const land = landField({ gAt, R, cx, cz, sun: [sx, sz] });
    const all = [...live.map((o) => o.t), ...around],
      list = [];
    for (const t of all) {
      const out = ss(480, 640, Math.hypot(t.x - cx, t.z - cz));
      if (
        out >= 1 ||
        ih(t.id, 77, 5) < out ||
        R.backdrop(t.x, t.z) > 0.2 ||
        gorgeAt(t.x, t.z) > 0.4 ||
        leftSide(t) ||
        onFloor(t.x, t.y, t.z) > 0.5
      )
        continue;
      list.push(t);
    }
    const lowSet = new Set(live.filter((o) => o.low || o.young).map((o) => o.t));
    const gateOf = (t) => {
      const x = t.x,
        z = t.z,
        keep = Math.max(
          guard(x, t.y, z),
          1 - ss(20, 50, lineD(t)),
          1 - ss(35, 90, mouthD(x, z)),
          R.backing(x, z),
          0.3 * ss(0.4, 0.9, R.clear(x, z)),
          0.9 * foreQ(x, z),
        );
      return (1 - keep) * (lowSet.has(t) ? 0.85 : 1);
    };
    const siteOk = (t) => t.height > 10 && lineD(t) > 50 && SN.den(t.x, t.z) > full * 0.25;
    const cMid = endC[2],
      gm = new Map(live.filter((o) => o.g).map((o) => [o.t, o.g.b]));
    hillDrifts({
      O,
      list,
      camA: cEnd,
      camM: cMid,
      camB: cEnd2,
      SA: seenIn(cEnd, all),
      SM: seenIn(cMid, all),
      SB: seenIn(cEnd2, all),
      gateOf,
      siteOk,
      gAt,
      land,
      hint,
      lit,
      clump,
      setSp,
      toConifer,
      stats,
      gOf: (t) => gm.get(t),
    });
  }
  if (Z) {
    const mineSet = new Set(live.map((o) => o.t));
    const all = [
        ...mineSet,
        ...trees.filter(
          (t) => !mineSet.has(t) && !gone.has(t) && Math.abs(t.x - Z.ox) < 450 && Math.abs(t.z - Z.oz) < 800,
        ),
        ...add.filter((t) => !mineSet.has(t)),
      ],
      can = (t) => mineSet.has(t) || (!!t.dress && !t.seat && !t.kind && !t.ruler);
    const cap = (f, k) => capLarch(all.filter(f), k, clump, toConifer, can),
      F3 = [Z.up, Z.down, Z.far],
      inB = (b) => (t) => Z.in(b, t.x, t.y, t.z);
    if (O.gorge > 0) {
      stats.gorgeLarch = F3.flatMap((b) => cap(inB(b), O.gorgeLarch));
      cap((t) => Z.floor(t.x, t.y, t.z) > 0.5 && !F3.some((b) => inB(b)(t)), O.gorgeLarch);
    }
    stats.hillLarch = cap(inB(Z.hill), O.hillLarch);
  }
  if (Z) for (const t of far) if (t.height > 26 && Math.hypot(t.x - cx, t.z - cz) < 600) setH(t, capH(t.height, 26));
  //
  const LAY = ['emergent', 'canopy', 'subcanopy'],
    form = {};
  for (const o of live) {
    const t = o.t,
      r = ih(t.id, 5, 4242),
      r2 = ih(t.id, 6, 4242),
      r3 = ih(t.id, 11, 4242),
      isL = t.species === 'larch';
    t.wild = 1;
    if (o.young) {
      t.tone = clamp((isL ? 1 : 1.06) + 0.15 * (r - 0.5), 0.7, 1.5);
      t.wide = 1.05;
      if (t.form === 'sparse') t.form = 'normal';
      continue;
    }
    const tn = (o.kb - 0.5) * 1.6 + 0.5 * n1(t.x, t.z, 120, 51);
    t.wide = (0.95 + 0.1 * r2) * (isL ? 1 : O.wide);
    t.tone = clamp(1 + O.tone * tn + 0.04 * o.rel + 0.12 * (o.core - 0.5) + 0.12 * o.yg, 0.7, 1.6);
    if (isL) {
      t.tone = clamp(0.82 + 0.36 * r3 + 0.3 * (o.kb - 0.5), 0.6, 1.3);
      t.hue = clamp(0.45 + 0.7 * (r - 0.5) + 0.4 * (o.kc - 0.5), 0.1, 0.8);
    } else t.hue = sat(mix(t.hue ?? 0.5, o.kb, 0.7));
    t.warm = (o.kb - 0.5) * 1.6 + 0.5 * o.yg;
    t.layer = LAY[o.layer];
    t.crowding = clamp(0.4 + 0.6 * o.closed, 0, 1.05);
    t.edgeAmt = sat(o.edge);
    t.edgeDir = [o.ox, o.oz];
    if (o.edge > 0.3) {
      t.edge = Math.max(t.edge || 0, sat(o.edge));
      t.openYaw = Math.atan2(-o.oz, o.ox);
      t.lean = Math.min(0.1, (t.lean || 0.02) + 0.04 * o.edge * r2);
      t.leanYaw = Math.atan2(o.oz, o.ox);
    }
    const famOn = !(R.backdrop(t.x, t.z) > 0.3);
    if ((t.form === 'sparse' || t.form === 'deadtop') && r3 < 0.95) t.form = 'normal';
    if (famOn) {
      closedForm(cohort(clump, t.x, t.y, t.z), isL, t.height, ih(t.id, 65, 8), r3, ih(t.id, 66, 8), form);
      t.wide = form.w * (isL ? 1 : O.wide);
      if (!isL) {
        t.tone = clamp(t.tone + form.tone, 0.7, 1.3);
        t.warm = form.warm;
        t.hue = sat(0.5 + 0.3 * form.warm + 0.2 * (r - 0.5));
      }
      t.lean = Math.max(t.lean || 0, form.lean * o.cw);
      if (!Number.isFinite(t.leanYaw)) t.leanYaw = r * 6.2832;
    }
    if (t.form === 'normal' && t.species !== 'pine') {
      let cls = famOn
        ? form.cls
        : o.kd < 0.35
          ? r < 0.5
            ? 'open'
            : 'mid'
          : o.kd < 0.6
            ? r < 0.6
              ? 'stand'
              : 'mid'
            : o.kc * 0.7 + 0.3 * r2 > 0.6
              ? 'stand'
              : 'mid';
      if (!famOn && r > 0.9) cls = 'old';
      if (o.low || o.reg) {
        t.wide = o.thick ? 1.0 : 1.1;
        t.crowding = o.reg ? 0.5 : 0.8;
        t.age = 0.3;
        if (!isL) t.tone = clamp(t.tone + (o.reg ? 0.05 : 0), 0.7, 1.3);
        cls = t.height < 6.5 ? 'sap' : r < 0.5 ? 'young' : r < 0.8 ? 'open' : 'mid';
        if (
          !isL &&
          t.height >= 5 &&
          t.height <= 14.5 &&
          (o.thick ? r < 0.4 : o.low || r < 0.6) &&
          classes.has(t.species + '/under')
        ) {
          cls = 'under';
          t.wide = 0.95 + 0.15 * r3;
          stats.under = (stats.under || 0) + 1;
        }
        if (o.reg) t.layer = 'regen';
      }
      if (classes.has(t.species + '/' + cls)) t.cls = cls;
      else if (classes.has(t.species + '/mid')) t.cls = 'mid';
    }
  }
  const olds = draws
    ? gatherOld({
        trees,
        O,
        clump,
        setH,
        setSp,
        gone,
        closeC,
        midC,
        endC,
        px,
        view,
        classes,
        stats,
        E,
        gH,
        trackD,
        R,
        mine: draws,
        seenIn,
        live,
        toConifer,
        leftSide,
        gorgeAt,
        onFloor,
      })
    : null;
  markDead({
    O,
    live,
    gone,
    meadow: (t) => R.cover(t.x, t.z).meadow || 0,
    others: trees.filter(
      (t) => !gone.has(t) && !t.wild && !t.scrub && Math.abs(t.x - cx) < 900 && Math.abs(t.z - cz) < 900,
    ),
    olds: olds || [],
    classes,
    setH,
    setSp,
    size,
    stats,
    mine: draws,
    nextId: () => ++nid,
    clump,
    shown: () => {
      const all = [
        ...live.map((o) => o.t),
        ...(olds || []).map((o) => o.t),
        ...far.filter((t) => Math.abs(t.x - cx) < 900 && Math.abs(t.z - cz) < 900),
      ];
      return [...seenC, endC[2]].map((c) => seenIn(c, all));
    },
  });
  //
  if (O.shyCull > 0 && closeC.length) {
    const all = live.map((o) => o.t),
      V = [endC[1], endC[3], ...midC.slice(0, 3)].map((c) => seenIn(c, all));
    let n = 0;
    for (const o of live) {
      const t = o.t;
      if (!(o.fl > 0.5) || !closeSees(t.x, t.y, t.z)) continue;
      let b = 0;
      for (const m of V) b = Math.max(b, m.get(t)?.v || 0);
      if (b < 0.3 && ih(t.id, 5, 78) < O.shyCull) {
        o.toFar = true;
        n++;
      }
    }
    stats.shyCulled = n;
  }
  if (O.gorgeSkip > 0 || O.shyCull > 0) {
    let n = 0;
    for (const o of live) {
      const t = o.t;
      if (o.fl > 0.5 && t.species !== 'snag' && (o.toFar || (O.gorgeSkip > 0 && size(t) < O.gorgeSkip))) {
        t.skip = true;
        t.radius *= 1.3;
        t.s2f = t.fill ? 0 : 1;
        n++;
      }
    }
    stats.skipped = n;
  }
  //
  const seat = SM?.treeSeat && SM.hasSeams?.(ctx) ? SM.treeSeat : null;
  let w = 0;
  for (const t of trees) if (!gone.has(t)) trees[w++] = t;
  trees.length = w;
  for (const t of add) {
    if (gone.has(t) || rockKeep(t)) continue;
    if (seat) {
      const y = seat(ctx, t);
      if (y == null) continue;
      t.y = y;
    } else if (T.alpsDrop && T.alpsDrop(t)) continue;
    trees.push(t);
  }
  __forge.hold(ctx, trees, E, api);
  if (typeof T.alpsTrees === 'function') T.alpsTrees(trees);
  stats.shelf = shelfTrees(ctx, trees, E, api);
  stats.chasmWild = chasmTrees(ctx, trees, E, api);
  //
  stats.chasm = chasmClear(ctx, trees);
  if (Array.isArray(api.coverTrees)) {
    const keep = api.coverTrees.filter((t) => R.w(t.x, t.z) <= 0.65);
    for (const t of trees)
      if (!t.skip && !t.scrub && R.w(t.x, t.z) > 0.65)
        keep.push({ x: t.x, y: t.y, z: t.z, height: t.height, species: t.species, hero: !!t.hero });
    api.coverTrees.length = 0;
    for (const t of keep) api.coverTrees.push(t);
  }
  const upd = {};
  if (api.canopyMaps && P('w_maps', 1)) {
    const maps = canopyMaps(E, trees, api.canopyUnder || [], P);
    upd.canopyMaps = maps;
    upd.canopyLightAt = (x, z) => maps.at(x, z);
  }
  const mine = trees.filter((t) => t.dress && !t.skip && !t.scrub),
    hs = mine.map((t) => t.height).sort((a, b) => a - b);
  Object.assign(stats, {
    near: mine.length,
    far: far.length,
    larchAll: +(mine.filter((t) => t.species === 'larch').length / Math.max(1, mine.length)).toFixed(3),
    h: [0.1, 0.5, 0.9, 0.98].map((p) => +(hs[(p * hs.length) | 0] || 0).toFixed(1)),
    ms: Math.round(performance.now() - t0),
  });
  const nf = trees.reduce((a, t) => a + (t.skip ? 1 : 0), 0);
  upd.stats = {
    ...api.stats,
    total: trees.length,
    near: trees.length - nf,
    far: nf,
    canopy: { ...(api.stats?.canopy || {}), wild: stats },
  };
  Object.assign(api, upd);
  if (ctx.forest?.trees === trees) Object.assign(ctx.forest, upd);
  return stats;
}
