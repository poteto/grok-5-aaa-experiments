import * as __bg from '../../core/eng/brisk-forest-grown.js';
import { canopyMaps as __bg_maps } from './canopylight.js';
import * as __bg_stale from '../../core/lit/stale.js';
import { __bgClaimed } from './valley.js';
import * as __wt from './forge-walltidy.js';
import { clearAltTrees } from '../terrain/scarp4/scarp-alt-trees.js';
import { mixTrees } from '../terrain/scarp4/mix-frame-trees.js';
import * as __adapt from '../../core/eng/adapt.js';
import { clearFanTrees } from '../terrain/flint/talus/flint-cliff-fans.js';
import { groveTrees } from '../terrain/flint/p4grove/trees.js';
import { dressForest } from './valley.js';
import { replant as replantSecond } from './replant.js';
import { rework } from './rework.js';
import { canopyPass } from './canopy.js';
import { hasGorge, fitGorge, gorgeReader, gorgeInside } from './gorgefit.js';
//
import * as S from '../../world/geo/site.js';
import { clamp, sat, mix, ss, ih, vn, fbm, rng, gauss, Field } from './snoise.js';
import { survey, sampleShots } from './site.js';
import { makeBands } from './bands.js';
import { easeHeroes, slopeClumps } from './touchup.js';
import {
  growCore,
  growTile,
  crownR,
  crownOut,
  SPECIES,
  CORE,
  fitCap,
  group,
  pickSpecies,
  carry,
  family,
  opening,
  stature,
} from './grow.js';
import { farLayer } from './far.js';
import { steadyGround, clearApron } from './ground.js';
import { camera, keyAt, plumeClear } from './vista.js';
import { makeFooting, siftFooting } from './footing.js';
import { regroup } from './groves.js';
import { finishEdges, seatLedges } from './edges.js';

const NEAR_R = 340; //
//
function handover(ctx) {
  if (!ctx.terrain.forestAt) return null;
  const c = ctx.param?.('landcanopy', 1300) ?? 1300;
  return [Math.min(c, 1400) * 0.8, Math.min(c + 600, 2000) * 0.8];
}
let last = null;

//
function camDistance(E) {
  const pts = [];
  for (const sh of E.shots)
    sh.keys.forEach((k, i) => {
      if (i % 4 === 0 || i === sh.keys.length - 1) pts.push(k.p);
    });
  if (!pts.length) {
    for (const a of E.L.VIEW_AREAS || []) for (const g of a.regions || [a.region]) if (g?.center) pts.push(g.center);
    if (!pts.length) pts.push([0, 0, 0]);
  }
  const F = new Field(256, 2048);
  for (let k = 0; k < F.d.length; k++) {
    const x = F.cx(k),
      z = F.cz(k);
    let b = 1e12;
    for (const p of pts) {
      const d = (p[0] - x) ** 2 + (p[2] - z) ** 2;
      if (d < b) b = d;
    }
    F.d[k] = Math.sqrt(b);
  }
  return (x, z) => F.at(x, z);
}

//
function makeFree(eyes, L) {
  const front = L.trainFrontS || ((t) => -130 + 7 * t);
  const S2 = eyes.map((k) => {
    const e = L.trackAt(front(k.t) - 8, 0, 0.3),
      dx = e[0] - k.p[0],
      dz = e[2] - k.p[2],
      l = Math.hypot(dx, dz) || 1;
    let fx = k.q[0] - k.p[0],
      fy = k.q[1] - k.p[1],
      fz = k.q[2] - k.p[2];
    const fl = Math.hypot(fx, fy, fz),
      hl = Math.hypot(fx, fz) || 1;
    return {
      p: k.p,
      e,
      l,
      ux: dx / l,
      uz: dz / l,
      fx: fx / hl,
      fz: fz / hl,
      low: Math.atan2(fy, hl) - ((k.fov * Math.PI) / 360) * 0.1,
    };
  });
  const areas = (L.VIEW_AREAS || []).flatMap((a) => (a.regions || [a.region]).filter((g) => g?.center));
  return (x, y, z) => {
    let r = 50;
    for (const s of S2) {
      const vx = x - s.p[0],
        vz = z - s.p[2],
        d = Math.hypot(vx, vz);
      if (d < 5) return 0;
      if (d < 40 && (vx * s.fx + vz * s.fz) / d > 0.5 && s.p[1] - y < 4)
        r = Math.min(r, s.p[1] + Math.tan(s.low) * d - y);
      const a = vx * s.ux + vz * s.uz,
        c = Math.abs(-vx * s.uz + vz * s.ux);
      if (a > 0 && a < s.l && c < 6 + a * 0.35) r = Math.min(r, s.p[1] + ((s.e[1] - s.p[1]) * a) / s.l - 0.3 - y);
    }
    for (const g of areas) {
      const d = Math.hypot(x - g.center[0], z - g.center[2]),
        rr = g.radius + 1;
      if (d < rr) r = Math.min(r, g.center[1] - Math.sqrt(rr * rr - d * d) - y);
    }
    return r;
  };
}

//
//
const LEAN = { live: 0.1, ledge: 0.1, odd: 0.2, snag: 0.3 }; //
function makeForeground(L, shots) {
  const front = L.trainFrontS || ((t) => -130 + 7 * t);
  const G = shots.map((sh) => {
    const V = sh.keys.map((k) => {
      const f0 = [k.q[0] - k.p[0], k.q[1] - k.p[1], k.q[2] - k.p[2]],
        l = Math.hypot(...f0) || 1,
        hl = Math.hypot(f0[0], f0[2]) || 1e-6;
      const f = f0.map((v) => v / l),
        r = [-f0[2] / hl, 0, f0[0] / hl],
        u = [-r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1]];
      const th = Math.tan((k.fov * Math.PI) / 360),
        e = L.trackPos(front(k.t) - 7),
        de = Math.hypot(e[0] - k.p[0], e[2] - k.p[2]);
      //
      const close = clamp(10 / th, 18, 60);
      return {
        p: k.p,
        f,
        r,
        u,
        th,
        reach: {
          live: Math.min(close * 1.3, 0.95 * de),
          ledge: Math.min(close * 0.4, 0.5 * de),
          odd: Math.max(close, Math.min(de, 110)),
          snag: Math.max(close * 1.3, Math.min(de + 8, 120)),
          log: Math.max(0.5 * close, Math.min(0.6 * de, 40)),
        },
      };
    });
    const c = V[V.length >> 1].p;
    let R = 0;
    for (const v of V) R = Math.max(R, Math.hypot(v.p[0] - c[0], v.p[2] - c[2]) + v.reach.snag + 40);
    return { c, R, V };
  });
  return (x, y, z, h, kind) => {
    const lean = LEAN[kind] ?? 0,
      n = h > 0 ? 6 : 1;
    for (const g of G) {
      if (Math.abs(x - g.c[0]) > g.R || Math.abs(z - g.c[2]) > g.R) continue;
      for (const v of g.V) {
        const dx = x - v.p[0],
          dz = z - v.p[2],
          R = v.reach[kind];
        if (dx * dx + dz * dz > R * R) continue;
        for (let i = 0; i < n; i++) {
          const up = n > 1 ? (h * i) / (n - 1) : 0,
            dy = y + up - v.p[1],
            pad = 1 + lean * up,
            w = dx * v.f[0] + dy * v.f[1] + dz * v.f[2];
          if (w < -pad) continue;
          const ww = Math.max(w, 0.5) * v.th;
          if (
            Math.abs(dx * v.r[0] + dz * v.r[2]) - pad < 1.15 * 1.78 * ww &&
            Math.abs(dx * v.u[0] + dy * v.u[1] + dz * v.u[2]) - pad < 1.15 * ww
          )
            return true;
        }
      }
    }
    return false;
  };
}

//
async function burntLogsStand(ctx) {
  try {
    const { initTrees } = await import('./trees/index.js'),
      flat = () => 0;
    const probe = Object.create(ctx, {
      baking: { value: true },
      quality: { value: 'live' },
      terrain: { value: Object.create(ctx.terrain, { heightAt: { value: flat }, surfaceAt: { value: flat } }) },
    });
    const r = await initTrees(probe, [
      {
        x: 0,
        y: 0,
        z: 0,
        id: 1,
        species: 'log',
        age: 0.7,
        height: 10,
        yaw: 0,
        tint: [1, 1, 1],
        hue: 0.5,
        vigor: 0,
        crowd: 0.2,
        form: 'charred',
        hero: false,
        radius: 0.4,
      },
    ]);
    for (const m of (await r?.bakeInput?.())?.meshes || []) {
      const P = m.positions || [],
        X = m.transforms;
      for (let i = 0; i + 2 < P.length; i += 3)
        if ((X ? X[1] * P[i] + X[4] * P[i + 1] + X[7] * P[i + 2] + X[10] : P[i + 1]) > 5) return true;
    }
  } catch {}
  return false;
}

export async function growStands(ctx) {
  const t0 = performance.now();
  const drawn = ctx.terrain;
  ctx = await steadyGround(ctx);
  ctx = __bg.watch(ctx);
  const L = ctx.layout,
    T = ctx.terrain;
  const shots = await sampleShots(L);
  const __g = await __bg.open(ctx, {
    survey: () => survey(ctx, S, shots),
    L,
    S,
    T,
    shots,
    cams: shots,
    drawn: drawn,
    maps: __bg_maps,
    adapt: __adapt.__bgState,
    opts: () => [__bg_stale.opt?.(ctx, 'canopy')],
    reports: ['canopy'],
    more: () => [
      __adapt.opt?.(ctx, 'forest'),
      __adapt.opt?.(ctx, 'adopt'),
      __adapt.opt?.(ctx, 'follow'),
      __adapt.opt?.(ctx, 'own'),
      __bgClaimed(ctx),
    ],
    holders: ['canopy'],
    valley: true,
    later: 'wildLater',
    passes: 1,
  });
  if (__g?.hit) return __bgRestore(ctx, __g, t0, drawn, L, T, shots);
  const E = survey(ctx, S, shots);
  __g?.surveyed(E);
  const hand = handover(ctx),
    FAR_R = hand ? Math.min(E.HALF, hand[1]) : 1500;
  const dist = camDistance(E),
    nearR = ctx.param?.('ffar', NEAR_R) ?? NEAR_R;
  const SH = shots.api || {};
  //
  //
  const reachS = new Field(192, 768);
  {
    const pts = E.shots.flatMap((s) => [s.keys[0], s.keys.at(-1)].map((k) => k.p));
    let C = SH.sightCorridors;
    try {
      if (typeof C === 'function') C = C();
    } catch {
      C = null;
    }
    const ends = Array.isArray(C) ? C.flatMap((o) => (o && o.e ? [o.e] : [])) : [];
    //
    const mark = (p, r) => {
      if (!p || !Number.isFinite(p[0])) return;
      for (let j = -r; j <= r; j += 8)
        for (let i = -r; i <= r; i += 8)
          if (reachS.inside(p[0] + i, p[2] + j)) reachS.d[reachS.idx(p[0] + i, p[2] + j)] = 1;
    };
    if (ends.length) {
      for (const o of C)
        if (o?.a && o.e) {
          const n = Math.ceil(Math.hypot(o.e[0] - o.a[0], o.e[2] - o.a[2]) / 6) || 1;
          for (let i = 0; i <= n; i++) mark([mix(o.a[0], o.e[0], i / n), 0, mix(o.a[2], o.e[2], i / n)], 24);
        }
    } else for (const p of pts) mark(p, 320);
  }
  const blocks = (x, y, z, h, r) => {
    if (!SH.sightClearance || (reachS.inside(x, z) && !reachS.d[reachS.idx(x, z)])) return false;
    for (const u of [0.3, 0.55, 0.8, 1])
      if (SH.sightClearance([x, y + h * u, z], 5 + r * (1.1 - u * 0.7)) < 0) return true;
    return false;
  };
  const { T: live, dead } = growCore(E, 1);
  const R = rng(77);
  const front1 = L.trainFrontS?.(L.DURATION || 35) ?? 100;
  const tA = L.TRESTLE?.sStart ?? -44,
    tB = L.TRESTLE?.sEnd ?? 26,
    clr = S.ROADBED?.clearHalf ?? 4.5;
  const inCore = (x, z) => Math.abs(x) < CORE && Math.abs(z) < CORE;
  //
  const inFore = makeForeground(L, shots);
  const seat = (x, z, h, force, tight) => {
    const y = T.heightAt(x, z);
    if (force) return y;
    if (T.waterAt?.(x, z)) return null;
    if (inFore(x, y, z, h, tight ? 'ledge' : 'live')) return null;
    const e = 1.5,
      gx = T.heightAt(x + e, z) - T.heightAt(x - e, z),
      gz = T.heightAt(x, z + e) - T.heightAt(x, z - e);
    if (gx * gx + gz * gz > 9 * (tight ? 1.8 : 1.3) ** 2) return null;
    const rock = T.rockAt?.(x, z) ?? T.coverAt?.(x, z)?.rock ?? 0;
    if (rock > 0.85) return null;
    if (T.surfaceAt && Math.abs(T.surfaceAt(x, z) - y) > 0.8) return null;
    if (E.occupied(x, z)) return null;
    const p = E.line(x, z),
      r = crownR(0, h, 0.5);
    const onB = p.s > tA - 6 && p.s < tB + 6;
    if (p.d < (onB ? 9 : clr + 1.5) + (y + h > p.y ? r * 0.7 : 0)) return null;
    if (plumeClear(L, p.s, p.d, y + h - p.y, r)) return null;
    if (E.hardRoom(x, y, z) < h) return null;
    const room = E.room(x, y, z);
    if (!tight && room < 100 && room - 8 * sat(0.5 + fbm(x / 22, z / 22, 2, 18)) < h) return null;
    if (blocks(x, y, z, h, r)) return null;
    return y;
  };
  //
  //
  const over = E.vista.info
    .filter((v) => v.main && E.line(v.c.p[0], v.c.p[2]).lat > 50)
    .flatMap((v) =>
      (v.moved ? [0.05, 0.35, 0.65, 0.95] : [0.2, 0.8]).map((u) => {
        const c = camera(keyAt(v.sh, u));
        return { c, lat: E.line(c.p[0], c.p[2]).lat, top: Math.min(-0.35, (v.g?.y ?? 0) - 0.3) };
      }),
    );
  const foreCap = (x, y, z) => {
    let cap = 99;
    if (!over.length) return cap;
    const lat = E.line(x, z).lat;
    if (lat < 12) return cap;
    for (const o of over) {
      if (lat > o.lat + 10) continue;
      const g = o.c.proj(x, y + 8, z);
      if (!g || Math.abs(g.x) > 1.25) continue;
      cap = Math.min(cap, o.c.yAt(x, z, o.top + 0.25 * ss(0.8, 1.2, Math.abs(g.x))) - y);
    }
    return cap;
  };
  //
  const compose = (sp, x, z, k, q) => {
    const dk = E.vista.dark(x, z),
      m = E.vista.mass(x, z);
    if (dk <= 0.05 && !m) return sp;
    const n = vn(x / 8, z / 8, 69) * 0.35,
      conif = E.moist[k] + 0.3 * family(x, z, 0.5) > 0.7 ? 2 : 1;
    const p = Math.max(dk > 0.05 ? 0.88 * ss(0.4, 0.85, dk + n) : 0, 0.9 * ss(0.0, -0.7, m + n));
    if (q < p) return sp === 1 || sp === 2 ? sp : conif;
    //
    return sp && q > 1 - 0.7 * ss(0.25, 0.75, m) * ss(0.3, 0.7, E.wL[k]) ? 0 : sp;
  };
  const raw = [];
  for (const [i, H] of (S.HERO_TREES || []).entries()) {
    const p = L.trackAt(H.s, H.lat, 0),
      y = T.heightAt(p[0], p[2]);
    raw.push({
      x: p[0],
      y,
      z: p[2],
      h: H.height || 20,
      sp: Math.max(0, SPECIES.indexOf(H.species)),
      age: 260,
      k: E.G.idx(p[0], p[2]),
      hero: H,
      g: 1,
    });
  }
  live.sort((a, b) => b.h - a.h);
  for (const g of E.vista.framing) raw.push({ ...g, k: E.G.idx(g.x, g.z), g: 1 });
  //
  const HN = 128,
    HC = 5,
    hash = Array.from({ length: HN * HN }, () => []);
  const hidx = (x, z) => clamp(((z + CORE) / HC) | 0, 0, HN - 1) * HN + clamp(((x + CORE) / HC) | 0, 0, HN - 1);
  for (const t of raw) hash[hidx(t.x, t.z)].push(t);
  const stumps = [];
  for (const t of live) {
    const d = dist(t.x, t.z),
      q = ih((t.x * 8) | 0, (t.z * 8) | 0, 5);
    //
    const hmin = mix(1.1, 4.5, ss(120, 420, d));
    if (t.spared && fitCap(E, t.x, t.y, t.z) < t.h) continue;
    if (!t.spared && t.h > 8 && E.td[t.k] > 50 && E.dk[t.k] < 0.3 && opening(t.x, t.z) > q) continue;
    if (t.h > 8 && !t.spared) t.h = Math.min(36, t.h * mix(1, stature(t.x, t.z), 0.8));
    {
      //
      const cap = fitCap(E, t.x, t.y, t.z);
      if (cap < 60 && t.h > 10 && d < 450 && E.td[t.k] > 30) t.h = Math.min(34, mix(t.h, Math.max(t.h, cap), 0.6)); //
      if (t.h > cap) {
        if (cap < 9 && q < 0.3 && E.vista.dark(t.x, t.z) < 0.4) {
          if (d < 200 && q < 0.1) dead.push({ ...t, ago: 20, how: 'cut' });
          continue;
        }
        t.age = Math.max(20, t.age * Math.sqrt(cap / t.h));
        t.h = cap;
        t.cap = cap;
      }
      t.fitted = cap < 60;
    }
    if (t.h < hmin || (t.h < 7 && q > mix(0.8, 0.5, ss(100, 300, d)))) continue;
    //
    const eg = E.gap[t.k] + 1.5 * E.dk[t.k] + 0.25;
    //
    {
      const q4 = ih((t.x * 8) | 0, (t.z * 8) | 0, 6);
      if (t.sp && q4 < (t.fitted ? 1 : 0.6) && family(t.x, t.z, ih((t.x * 8) | 0, (t.z * 8) | 0, 7)) < E.wL[t.k] * 0.95)
        t.sp = q < E.wP[t.k] ? 3 : 0;
      t.sp = compose(t.sp, t.x, t.z, t.k, q4);
    }
    if (E.td[t.k] < 70 && t.h > 14 && !t.spared && q < ss(70, 20, E.td[t.k]) * ss(0.5, -0.2, eg) * 0.8)
      t.h = t.h * (0.45 + 0.3 * ih((t.x * 8) | 0, 3));
    {
      const rm = E.room(t.x, t.y, t.z) - 9;
      if (rm < t.h && rm > 6 && t.h > 12) {
        if (q < 0.4) dead.push({ ...t, ago: 20, how: 'cut' });
        t.age *= (rm / t.h) * 0.8;
        t.h = rm * (0.7 + 0.3 * ih((t.z * 8) | 0, 77));
      }
    }
    if (!t.hero && t.h > 2 && foreCap(t.x, t.y, t.z) < 60) continue; //
    const y = seat(t.x, t.z, t.h);
    if (y === null) {
      if (t.h > 10 && d < 200 && E.room(t.x, t.y, t.z) < t.h) dead.push({ ...t, ago: 20, how: 'cut' });
      continue;
    }
    t.y = y;
    const k = hidx(t.x, t.z),
      rr = crownR(t.sp, t.h, 0.6);
    let ok = true;
    for (let j = -1; j <= 1 && ok; j++)
      for (let i = -1; i <= 1 && ok; i++)
        for (const o of hash[k + j * HN + i] || []) {
          const dd = Math.hypot(o.x - t.x, o.z - t.z);
          if (
            dd <
            (o.hero || o.framing
              ? 5
              : Math.max(
                  1.2,
                  (t.h < 8 ? 0.55 : (E.dk[t.k] > 0.5 ? 0.55 : mix(0.62, 0.85, ss(150, 400, d))) * (0.7 + 0.8 * q)) *
                    (rr + crownR(o.sp, o.h, 0.6)),
                ))
          ) {
            ok = false;
            break;
          }
        }
    if (!ok) continue;
    hash[k].push(t);
    raw.push(t);
  }
  //
  {
    const Q = rng(6161);
    for (let n = 0; n < 70000 && raw.length < 10000; n++) {
      const x = (Q() * 2 - 1) * CORE,
        z = (Q() * 2 - 1) * CORE,
        q = Q(),
        q2 = Q(),
        q3 = Q(),
        k = E.G.idx(x, z),
        d = dist(x, z);
      if (d > nearR || E.clear[k] > 0.25 || E.ava[k] > 0.3 || E.WD[k] < 8 || (E.kind[k] > 1 && E.since[k] < 30))
        continue;
      const gp = group(x, z);
      if (q3 > carry(E, k, x, z) * (0.7 + 0.4 * gp)) continue;
      const y0 = T.heightAt(x, z),
        yr = Math.min(200, E.since[k]);
      if (foreCap(x, y0, z) < 60) continue;
      let h =
        (E.vista.top(x, z) - y0 < 55 ? 6 + 26 * Math.sqrt(q) : 9 + 17 * Math.sqrt(q)) *
        E.hq[k] *
        stature(x, z) *
        (0.85 + 0.2 * gp) *
        (0.6 + 0.4 * ss(40, 120, yr));
      h = Math.min(h * (0.65 + 0.35 * ss(12, 40, E.td[k])), fitCap(E, x, y0, z));
      if (h < mix(3.5, 7, ss(100, 340, d))) continue;
      const c = hidx(x, z),
        lim = (1.4 + 0.11 * h + d / 130) ** 2;
      let ok = true;
      for (let j = -1; j <= 1 && ok; j++)
        for (let e = -1; e <= 1 && ok; e++)
          for (const o of hash[c + j * HN + e] || [])
            if ((o.x - x) ** 2 + (o.z - z) ** 2 < (o.hero || o.framing ? 30 : lim)) {
              ok = false;
              break;
            }
      if (!ok) continue;
      const y = seat(x, z, h);
      if (y === null) continue;
      let sp = pickSpecies(E, k, family(x, z, q2));
      sp = compose(sp, x, z, k, Q());
      const t = { x, y, z, h, sp, age: 20 + h * 6, k, g: 0.75 };
      hash[c].push(t);
      raw.push(t);
    }
  }
  //
  {
    const Q = rng(4242),
      freeAbove = makeFree(
        shots.flatMap((s) => s.keys),
        L,
      );
    for (let n = 0; n < 2600; n++) {
      const cx = (Q() * 2 - 1) * 260,
        cz = (Q() * 2 - 1) * 260,
        k = E.G.idx(cx, cz);
      if (
        E.clear[k] < 0.4 ||
        E.td[k] < 14 ||
        E.ground[k] < 0.5 ||
        dist(cx, cz) > 160 ||
        dist(cx, cz) < 30 ||
        vn(cx / 14, cz / 14, 63) < -0.1
      )
        continue;
      if (vn(cx / 7, cz / 7, 64) < 0.0) continue;
      const sp = Q() < 0.5 ? 0 : Q() < 0.5 ? 3 : 1,
        m = 4 + ((Q() * 10) | 0),
        lead = 0.9 + Q() * 1.8;
      for (let i = 0; i < m; i++) {
        const x = cx + gauss(Q) * 2.2,
          z = cz + gauss(Q) * 2.2,
          y = T.heightAt(x, z);
        if (foreCap(x, y, z) < 60) continue;
        let h = lead * (i ? 0.35 + 0.6 * Q() : 1);
        const f = Q();
        h = Math.min(h, freeAbove(x, y, z));
        if (h < 0.7 || inFore(x, y, z, h, 'live')) continue;
        if (
          T.waterAt?.(x, z) ||
          E.occupied(x, z) ||
          (T.rockAt?.(x, z) ?? 0) > 0.6 ||
          E.line(x, z).d < 8 ||
          blocks(x, y, z, h, 0.5)
        )
          continue;
        const hh = hidx(x, z);
        if (hash[hh].some((o) => Math.hypot(o.x - x, o.z - z) < 0.7)) continue;
        const t = { x, y, z, h, sp: f < 0.8 ? sp : 0, age: 6 + h * 5, k: E.G.idx(x, z), g: 1 };
        hash[hh].push(t);
        raw.push(t);
      }
    }
  }
  //
  {
    const Q = rng(7373);
    let planted = 0;
    const slopeAt = (x, z, e) =>
      Math.hypot(T.heightAt(x + e, z) - T.heightAt(x - e, z), T.heightAt(x, z + e) - T.heightAt(x, z - e)) / (2 * e);
    const sEnd = Math.max(tB + 130, front1 + 30);
    const spots = [];
    for (let n = 0; n < 900; n++) {
      const s = tB - 5 + Q() * (sEnd - tB + 5),
        lat = 14 + Q() * 150,
        a = Q(),
        b = Q(),
        p = L.trackAt(s, lat, 0),
        x = p[0],
        z = p[2];
      if (!inCore(x, z)) continue;
      const y = T.heightAt(x, z),
        cap = foreCap(x, y, z),
        bank = s < tB + 110 && lat < 100 && p[1] - y > 6;
      if (cap > 60 && !bank) continue;
      //
      const sl = slopeAt(x, z, 2.5),
        around = slopeAt(x, z, 12),
        k = E.G.idx(x, z),
        rock = T.rockAt?.(x, z) ?? 0;
      if (sl > 0.75 || rock > 0.7 || (E.WD[k] < 5 && y - E.WY[k] < 2)) continue;
      spots.push({
        x,
        y,
        z,
        cap,
        a,
        b,
        bank,
        merit:
          (around - sl) * 3 -
          sl +
          (bank ? 0.8 : 0) +
          0.5 * ss(60, 20, lat) * (bank ? 1 : 0) +
          vn(x / 20, z / 20, 361) * 0.4 +
          a * 0.3,
      });
    }
    spots.sort((m, n) => n.merit - m.merit);
    const chosen = [];
    for (const o of spots) {
      if (chosen.length >= 16) break;
      if (chosen.some((c) => Math.hypot(c.x - o.x, c.z - o.z) < 22 + 14 * o.b)) continue;
      const lead = Math.min(mix(7, 15, o.b), o.cap, E.room(o.x, o.y, o.z) - 4);
      if (lead < 4) continue;
      const m = 8 + ((o.a * 10) | 0),
        sp = o.a < 0.45 ? 1 : o.a < 0.7 ? 0 : o.a < 0.85 ? 2 : 3,
        rad = 3 + lead * 0.4,
        dir = o.a * 20,
        ax = Math.cos(dir),
        az = Math.sin(dir);
      let got = 0;
      for (let i = 0; i < m * 2 && got < m; i++) {
        const u = i ? gauss(Q) * rad * 1.3 : 0,
          v = i ? gauss(Q) * rad * 0.7 : 0,
          x = o.x + ax * u - az * v,
          z = o.z + az * u + ax * v,
          q = Q(),
          q2 = Q(),
          y0 = T.heightAt(x, z);
        let h = lead * (i ? clamp(1 - (0.4 * Math.hypot(u, v)) / rad, 0.3, 0.95) * (0.7 + 0.35 * q) : 1);
        h = Math.min(h, foreCap(x, y0, z));
        if (h < 2 || slopeAt(x, z, 2) > 0.9) continue;
        const c = hidx(x, z);
        let ok = true;
        for (let j = -1; j <= 1 && ok; j++)
          for (let e = -1; e <= 1 && ok; e++)
            for (const t of hash[c + j * HN + e] || [])
              if ((t.x - x) ** 2 + (t.z - z) ** 2 < (1.3 + 0.12 * h) ** 2) {
                ok = false;
                break;
              }
        if (!ok) continue;
        const y = seat(x, z, h);
        if (y === null) continue;
        const t = { x, y, z, h, sp: q2 < 0.8 ? sp : q2 < 0.9 ? 0 : 2, age: 20 + h * 6, k: E.G.idx(x, z), g: 0.9 };
        hash[c].push(t);
        raw.push(t);
        got++;
      }
      if (got >= 5) {
        chosen.push(o);
        planted += got;
      } else
        for (let i = 0; i < got; i++) {
          const t = raw.pop();
          hash[hidx(t.x, t.z)].pop();
        }
    }
    E.benchTrees = planted;
  }
  //
  {
    const Q = rng(9494);
    let planted = 0;
    E.ledges = [];
    const eyes = E.shots
      .filter((s) => s.keys.some((k) => E.line(k.p[0], k.p[2]).lat > 15))
      .map((s) => camera(keyAt(s, 0.5)));
    const ht = (x, z) => T.heightAt(x, z),
      mid = L.trackPos((tA + tB) / 2);
    for (let n = 0; n < 14000 && planted < 360; n++) {
      const x = mid[0] + (Q() * 2 - 1) * 170,
        z = mid[2] + (Q() * 2 - 1) * 200,
        q = Q(),
        q2 = Q();
      const k = E.G.idx(x, z);
      if (E.WD[k] < 5 || E.WD[k] > 110 || E.td[k] < 14) continue;
      const gx = ht(x + 1.5, z) - ht(x - 1.5, z),
        gz = ht(x, z + 1.5) - ht(x, z - 1.5),
        sl = Math.hypot(gx, gz) / 3;
      if (sl > 0.95) continue;
      const bx = ht(x + 8, z) - ht(x - 8, z),
        bz = ht(x, z + 8) - ht(x, z - 8),
        bl = Math.hypot(bx, bz);
      if (bl < 4) continue;
      const ux = bx / bl,
        uz = bz / bl,
        y0 = ht(x, z),
        drop = y0 - ht(x - ux * 9, z - uz * 9),
        rise = ht(x + ux * 9, z + uz * 9) - y0;
      if (drop < 6 || ((T.rockAt?.(x - ux * 7, z - uz * 7) ?? 1) < 0.3 && drop < 9)) continue;
      if (
        !eyes.some((c) => {
          const g = c.proj(x, y0 + 3, z);
          return g && g.w < 330 && Math.abs(g.x) < 1.05 && Math.abs(g.y) < 1.1;
        })
      )
        continue;
      if (E.ledges.some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < 36)) continue;
      const rocky = (T.rockAt?.(x, z) ?? 0) > 0.5 || rise > 6,
        sp = q < 0.35 ? 2 : q < 0.7 ? 0 : 1,
        m = 4 + ((q2 * 6) | 0),
        lead = (rocky ? 4 : 7) + 7 * q2;
      let got = 0;
      for (let i = 0; i < m * 2 && got < m; i++) {
        const along = i ? gauss(Q) * 3.2 : 0,
          up = 0.8 + Math.abs(gauss(Q)) * 1.2,
          px = x - uz * along + ux * up,
          pz = z + ux * along + uz * up,
          py = ht(px, pz),
          r1 = Q(),
          r2 = Q();
        if (Math.abs(py - y0) > 4 || Math.hypot(ht(px + 1, pz) - ht(px - 1, pz), ht(px, pz + 1) - ht(px, pz - 1)) > 2.4)
          continue;
        let h = Math.min(lead * (i ? 0.35 + 0.6 * r1 : 1), foreCap(px, py, pz), E.hardRoom(px, py, pz) - 0.5);
        if (h < 1.5) continue;
        const c = hidx(px, pz),
          lim = (0.9 + 0.12 * h) ** 2;
        let ok = true;
        for (let j = -1; j <= 1 && ok; j++)
          for (let e = -1; e <= 1 && ok; e++)
            for (const t of hash[c + j * HN + e] || [])
              if ((t.x - px) ** 2 + (t.z - pz) ** 2 < Math.max(lim, (0.1 * t.h) ** 2)) {
                ok = false;
                break;
              }
        if (!ok) continue;
        const y = seat(px, pz, h, false, true);
        if (y === null) continue;
        const t = { x: px, y, z: pz, h, sp: r2 < 0.8 ? sp : 2, age: 20 + h * 8, k: E.G.idx(px, pz), g: 0.7 };
        hash[c].push(t);
        raw.push(t);
        got++;
      }
      if (got >= 2) {
        planted += got;
        E.ledges.push({ x, y: y0, z, ux, uz });
      } else
        for (let i = 0; i < got; i++) {
          const t = raw.pop();
          hash[hidx(t.x, t.z)].pop();
        }
    }
    E.ledgeTrees = planted;
  }
  //
  {
    const Q = rng(5151);
    for (let n = 0; n < 40000; n++) {
      const x = (Q() * 2 - 1) * CORE,
        z = (Q() * 2 - 1) * CORE,
        q = Q(),
        q2 = Q(),
        k = E.G.idx(x, z);
      if (E.dk[k] < 0.2 || E.vista.dark(x, z) < 0.55 + 0.4 * q) continue;
      if (E.ground[k] < 0.3 || E.td[k] < 16 || E.ava[k] > 0.5 || E.clear[k] > 0.6 + 0.6 * q2) continue;
      if (vn(x / 8, z / 8, 69) < -0.4) continue;
      const y0 = T.heightAt(x, z),
        h = Math.min(fitCap(E, x, y0, z), 10 + 16 * q2, E.room(x, y0, z) - 6);
      if (h < 4) continue;
      const c = hidx(x, z);
      let ok = true;
      for (let j = -1; j <= 1 && ok; j++)
        for (let i = -1; i <= 1 && ok; i++)
          for (const o of hash[c + j * HN + i] || [])
            if ((o.x - x) ** 2 + (o.z - z) ** 2 < (o.hero ? 36 : (1.4 + 0.16 * h) ** 2)) {
              ok = false;
              break;
            }
      if (!ok) continue;
      const y = seat(x, z, h);
      if (y === null) continue;
      const t = { x, y, z, h, sp: E.moist[k] + 0.3 * q > 0.65 ? 2 : 1, age: 40 + h * 5, k, g: 0.85 };
      hash[c].push(t);
      raw.push(t);
    }
  }
  //
  const outer = [],
    far = [];
  const tile = 80,
    tiles = Math.ceil(FAR_R / tile);
  const eyesF = E.vista.info.filter((v) => v.wide).map((v) => ({ a: v.c.az, w: Math.atan(v.c.tw) + 0.25, p: v.c.p }));
  for (let j = -tiles; j < tiles; j++)
    for (let i = -tiles; i < tiles; i++) {
      const cx = (i + 0.5) * tile,
        cz = (j + 0.5) * tile;
      if (Math.abs(cx) + tile / 2 <= CORE && Math.abs(cz) + tile / 2 <= CORE) continue;
      const d = dist(cx, cz),
        rc = Math.hypot(cx, cz);
      if (hand && rc > FAR_R + tile) continue;
      const near0 = hand
          ? d < 420
            ? 6
            : mix(7.5, 12.5, ss(450, 1400, d))
          : d < 600
            ? 6.5
            : mix(8, 13, ss(600, 1500, d)),
        seenTile =
          !eyesF.length ||
          eyesF.some((e) => {
            let a = Math.atan2(cz - e.p[2], cx - e.p[0]) - e.a;
            a -= 6.283185 * Math.round(a / 6.283185);
            return Math.abs(a) < e.w;
          });
      const sp = seenTile && d > 500 ? near0 * 0.92 : d > 500 && eyesF.length ? near0 * 1.4 : near0;
      growTile(E, i, j, tile, sp, inCore, (s, x, z, h, age, k, r3) => {
        const dd = dist(x, z),
          isFar = dd + 120 * vn(x / 90, z / 90, 41) > nearR;
        s = compose(s, x, z, k, ih((x * 8) | 0, (z * 8) | 0, 6));
        //
        if (hand) {
          const o = ss(hand[0], hand[1], Math.hypot(x, z));
          if (!seenTile && ih((x * 4) | 0, (z * 4) | 0, 12) < 0.5 * o) return;
        }
        if (h < (isFar ? 5 : 4)) return;
        if (E.td[k] < 30) {
          const p = E.line(x, z);
          if (p.d < 12) return;
        }
        const y = T.heightAt(x, z);
        if (dd < 700 && blocks(x, y, z, h, crownR(s, h, 0.5))) return;
        if (dd < 500) {
          const rm = E.room(x, y, z) - 3;
          if (rm < h) {
            if (rm < 8) return;
            h = rm;
          }
          if (E.occupied(x, z)) return;
        } else if (h > 6 && E.room(x, y, z) < h) return;
        if (dd < 100 && inFore(x, y, z, h, 'live')) return;
        const o = { x, y, z, h, sp: s, age, k, g: 0.8 };
        if (isFar) {
          o.widen = Math.min(2.0, 0.8 + sp / 11);
          far.push(o);
        } else if (h > mix(5, 9, ss(250, 500, dd))) outer.push(o);
      });
    }
  if (hand && hand[1] < 2600) {
    //
    //
    const Q = rng(8080),
      R1 = 2800,
      eyes = eyesF,
      bandAt = makeBands(S.GEOLOGY?.beddingUp);
    const inSight = (x, z) =>
      !eyes.length ||
      eyes.some((e) => {
        let a = Math.atan2(z - e.p[2], x - e.p[0]) - e.a;
        a -= 6.283185 * Math.round(a / 6.283185);
        return Math.abs(a) < e.w;
      });
    const merit = (cx, cz) => {
      const cy = T.heightAt(cx, cz),
        hx = T.heightAt(cx + 30, cz),
        hz = T.heightAt(cx, cz + 30),
        lx = T.heightAt(cx - 30, cz),
        lz = T.heightAt(cx, cz - 30);
      const gx = (hx - lx) / 60,
        gz = (hz - lz) / 60,
        gl0 = Math.hypot(gx, gz);
      if (gl0 > 1.2) return null;
      const expo = clamp(
        (cy -
          (T.heightAt(cx + 100, cz) + T.heightAt(cx - 100, cz) + T.heightAt(cx, cz + 100) + T.heightAt(cx, cz - 100)) /
            4) /
          25,
        -1,
        1,
      );
      const asp = clamp(-gz / Math.max(0.3, gl0), -1, 1),
        rel = clamp(
          (cy -
            (T.heightAt(cx + 300, cz) +
              T.heightAt(cx - 300, cz) +
              T.heightAt(cx, cz + 300) +
              T.heightAt(cx, cz - 300)) /
              4) /
            80,
          -1,
          1,
        );
      return {
        gx,
        gz,
        gl0,
        grove: bandAt(
          cx,
          cz,
          cy,
          rel * 0.8 + 0.5 * (ss(40, 300, cy) - 0.4),
          expo,
          asp,
          0.6 * (T.gullyAt?.(cx, cz) || 0),
        ),
      };
    };
    //
    const cal = [];
    for (let n = 0; n < 300; n++) {
      const a = Q() * 6.2832,
        r = mix(FAR_R, R1, Q());
      const o = merit(Math.cos(a) * r, Math.sin(a) * r);
      if (o) cal.push(o.grove);
    }
    cal.sort((a, b) => a - b);
    const RING_T = cal.length ? cal[(cal.length * 0.65) | 0] : 0;
    for (let n = 0; n < 11000; n++) {
      const a = Q() * 6.2832,
        r = Math.sqrt(mix(1300 * 1300, R1 * R1, Q())),
        cx = Math.cos(a) * r,
        cz = Math.sin(a) * r,
        seed = Q(),
        gh = 0.85 + 0.35 * Q();
      if (r < FAR_R - 60) continue;
      const vis = inSight(cx, cz);
      if (seed > (vis ? 1 : r < 2300 ? 0.05 : 0) * ss(R1, R1 - 400, r)) continue;
      const f = T.forestAt(cx, cz);
      if (f < 0.3) continue;
      const spot = merit(cx, cz);
      if (!spot) continue;
      const { gx, gz, gl0, grove } = spot;
      //
      const larchG = grove > RING_T,
        dens = larchG ? 0.3 : 1;
      if (Q() > dens || (T.screeAt?.(cx, cz) || 0) + (T.rockAt?.(cx, cz) || 0) > 0.3) continue;
      const gl = gl0 || 1,
        m = 14;
      for (let i = 0; i < m; i++) {
        const along = gauss(Q) * 28,
          across = gauss(Q) * 18,
          x = cx + (gx * along - gz * across) / gl,
          z = cz + (gz * along + gx * across) / gl,
          q = Q(),
          h = (19 + 9 * Q()) * gh * (0.8 + 0.2 * f);
        if (f < 0.8 && T.forestAt(x, z) < 0.25) continue;
        far.push({
          x,
          y: T.heightAt(x, z) - 1.5,
          z,
          h,
          sp: larchG === q > 0.08 ? 0 : q > 0.75 ? 2 : 1,
          age: 100,
          k: E.G.idx(x, z),
          widen: 2.4,
          ring: 1,
        });
      }
    }
  }
  //
  const trees = [];
  let id = 1;
  //
  const canN = 512,
    can = new Field(canN, 512),
    lit = new Field(canN, 512),
    wide = new Field(E.N, E.HALF);
  const splat = (F, x, z, r, v) => {
    const c = F.c,
      n = F.n,
      rr = Math.ceil(r / c),
      k0 = F.idx(x, z),
      ci = k0 % F.n,
      cj = (k0 / F.n) | 0;
    for (let j = Math.max(0, cj - rr); j <= Math.min(F.n - 1, cj + rr); j++)
      for (let i = Math.max(0, ci - rr); i <= Math.min(F.n - 1, ci + rr); i++) {
        const dx = (i - ci) * c,
          dz = (j - cj) * c,
          q = (dx * dx + dz * dz) / (r * r);
        if (q < 1) F.d[j * F.n + i] += v * (1 - q);
      }
  };
  const all = raw.concat(outer);
  for (const t of all) {
    const r = crownR(t.sp, t.h, 0.5);
    t.r = r;
    if (can.inside(t.x, t.z)) {
      splat(can, t.x, t.z, r * 1.5 + 1, t.sp ? 0.9 : 0.55);
      if (t.sp === 0 && t.h > 5)
        splat(lit, t.x + E.wind[0] * t.h * 0.15, t.z + E.wind[1] * t.h * 0.15, r * 1.8 + 2, t.hero ? 1.6 : 0.6);
    }
  }
  for (const t of all.concat(far)) {
    if (t.ring) continue;
    const k = E.G.idx(t.x, t.z);
    wide.d[k] += (3.14 * (t.r || crownR(t.sp, t.h)) ** 2 * (t.widen ? t.widen ** 2 : 1)) / (E.c * E.c);
  }
  const canopyAt = (x, z) =>
    can.inside(x * 1.02, z * 1.02)
      ? 1 - Math.exp(-1.3 * can.at(x, z))
      : E.G.inside(x, z)
        ? sat(wide.at(x, z) * 1.3)
        : 0;
  const hueOf = (t, q) => {
    const k = t.k,
      odd = ih((t.x * 4) | 0, (t.z * 4) | 0, 9);
    if (t.sp) return q;
    return clamp(
      0.45 +
        clamp(t.y / 100, -3, 3) * 0.04 +
        0.05 * E.asp[k] -
        (E.moist[k] - 0.45) * 0.3 +
        0.22 * E.hue[k] +
        gauss(R) * 0.07 +
        (odd < 0.05 ? -0.25 : odd > 0.95 ? 0.2 : 0) +
        (t.age < 40 ? -0.07 : t.age > 220 ? 0.05 : 0),
      0.05,
      0.97,
    );
  };
  const ageOf = (a) =>
    a < 15
      ? mix(0.05, 0.2, a / 15)
      : a < 60
        ? mix(0.2, 0.58, (a - 15) / 45)
        : a < 160
          ? mix(0.58, 0.84, (a - 60) / 100)
          : mix(0.84, 1, sat((a - 160) / 200));
  const oddNear = (t) => inFore(t.x, t.y, t.z, t.h, 'odd');
  const push = (o) => {
    o.id = id++;
    trees.push(o);
    return o;
  };
  for (const t of all) {
    const k = t.k;
    let crowd = sat(can.at(t.x, t.z) / 1.8),
      ox = 0,
      oz = 0;
    for (let a = 0; a < 8; a++) {
      const ex = Math.cos(a * 0.7854),
        ez = Math.sin(a * 0.7854),
        v = can.at(t.x + ex * 6, t.z + ez * 6);
      ox -= ex * v;
      oz -= ez * v;
    }
    const ol = Math.hypot(ox, oz),
      q = R(),
      q2 = R(),
      q3 = R();
    const hue = t.hero ? 0.62 : hueOf(t, q);
    const v = (0.88 + 0.2 * q2) * (t.sp && (E.dk[k] > 0.4 || t.framing) ? 0.85 : 1),
      w = vn(t.x / 18, t.z / 18, 55) * 0.05;
    let form = 'normal';
    const exposed = ss(-160, 20, E.tl[k]) + ss(0.5, 1, E.expo[k]) * 0.5;
    if (!t.hero && !t.framing && t.h > 4) {
      if (q3 < exposed * 0.6) form = 'flagged';
      else if (q3 > 1 - (0.015 + 0.2 * ss(180, 320, t.age) + 0.15 * E.ava[k])) form = 'broken';
      if (form !== 'normal' && oddNear(t)) form = 'normal';
    }
    let openYaw = ol > 0.3 ? Math.atan2(-oz, ox) : R() * 6.2832;
    if (form === 'flagged') openYaw = Math.atan2(-E.wind[1], E.wind[0]);
    const o = push({
      x: t.x,
      y: t.y,
      z: t.z,
      id: 0,
      species: SPECIES[t.sp],
      age: ageOf(t.age),
      height: Math.min(38, t.h),
      yaw: R() * 6.2832,
      tint: [v + w, v * (0.98 + 0.04 * q3), v - w],
      hue,
      vigor: clamp(
        0.35 + 0.5 * (t.g ?? 0.8) + 0.2 * (q - 0.5) - 0.15 * ss(200, 350, t.age) + 0.1 * (E.hq[k] - 0.8),
        0.2,
        1,
      ),
      crowd,
      form,
      hero: !!t.hero,
      radius: crownOut(t.sp, t.h, crowd * 0.6),
    });
    o.openYaw = openYaw;
    if (t.framing) {
      o.framing = t.framing;
      o.crowd = 0.25;
      o.radius = crownR(t.sp, t.h, 0.1);
      o.vigor = 0.95;
    }
    if (form === 'flagged') o.yaw = openYaw;
    if (t.hero) {
      o.name = t.hero.name;
      o.vigor = 0.85;
      o.radius = crownR(t.sp, t.h, 0.1);
      if (t.hero.sheds) o.sheds = true;
    }
  }
  //
  const counts = { snag: 0, log: 0 };
  const windYaw = Math.atan2(E.wind[1], E.wind[0]);
  const standUp = await burntLogsStand(ctx),
    burntLogs = [];
  const addDead = (t, species, form, len, yaw) => {
    if (species === 'snag' && (inFore(t.x, t.y, t.z, len, 'snag') || nearShot(t.x, t.z, 15))) return false;
    if (species === 'snag') {
      const p = E.line(t.x, t.z);
      if (plumeClear(L, p.s, p.d, t.y + len - p.y, 0.2 * len)) return false;
    }
    if (species === 'log' && form === 'charred' && standUp) {
      burntLogs.push({ x: t.x, y: t.y, z: t.z, len, yaw });
      counts.log++;
      return true;
    } //
    const v = 0.85 + 0.3 * R();
    push({
      x: t.x,
      y: t.y,
      z: t.z,
      id: 0,
      species,
      age: ageOf(t.age || 120),
      height: len,
      yaw,
      tint: [v, v, v],
      hue: 0.5,
      vigor: 0,
      crowd: 0.2,
      form,
      hero: false,
      radius: species === 'log' ? 0.4 : 0.8,
      cause: t.how,
    });
    counts[species]++;
    return true;
  };
  const tryLog = (t, dir, len, form) => {
    const dx = Math.cos(dir),
      dz = Math.sin(dir),
      mx = t.x + (dx * len) / 2,
      mz = t.z + (dz * len) / 2;
    const y0 = T.heightAt(t.x, t.z),
      y1 = T.heightAt(t.x + dx * len, t.z + dz * len),
      ym = T.heightAt(mx, mz);
    if (Math.abs(ym - (y0 + y1) / 2) > 0.4 || Math.abs(y1 - y0) > len * 0.35) return;
    for (const [px, py, pz] of [
      [t.x, y0, t.z],
      [mx, ym, mz],
      [t.x + dx * len, y1, t.z + dz * len],
    ])
      if (
        E.line(px, pz).d < clr + 3 ||
        T.waterAt?.(px, pz) ||
        E.occupied(px, pz) ||
        E.hardRoom(px, py, pz) < 1.2 ||
        blocks(px, py, pz, 1, -3.5) ||
        nearShot(px, pz, 10) ||
        inFore(px, py + 0.5, pz, 0, 'log')
      )
        return;
    addDead({ ...t, x: mx, y: ym, z: mz }, 'log', form, len, -dir);
  };
  const eyes = E.shots.flatMap((s) => s.keys.filter((_, i) => i % 2 === 0).map((k) => k.p));
  const nearShot = (x, z, r) => eyes.some((p) => (p[0] - x) ** 2 + (p[2] - z) ** 2 < r * r);
  const stHash = new Set();
  for (let i = dead.length - 1; i > 0; i--) {
    const j = (R() * (i + 1)) | 0;
    [dead[i], dead[j]] = [dead[j], dead[i]];
  }
  for (const t of dead) {
    const q = R(),
      q2 = R(),
      q3 = R(),
      d = dist(t.x, t.z);
    if (d > 320) continue;
    const fc = foreCap(t.x, t.y, t.z);
    if (fc < 60 && !(t.how === 'cut' && q > 0.07)) continue;
    const burnt = E.F.burn.at(t.x, t.z);
    if (t.how === 'cut') {
      if (t.h < 9) continue;
      if (q < 0.035 && counts.snag < 160) {
        const len = t.h * (0.45 + 0.45 * q2),
          y = seat(t.x, t.z, len);
        if (y !== null && E.line(t.x, t.z).d > 9 && addDead({ ...t, y }, 'snag', 'charred', len, q3 * 6.283)) continue;
      }
      if (q < 0.07 && counts.log < 260 && burnt > 0.2) {
        tryLog(t, q3 * 6.283, t.h * (0.3 + 0.3 * q2), 'charred');
        continue;
      }
      const key = ((t.x / 4) | 0) * 4096 + ((t.z / 4) | 0);
      if (stHash.has(key) || E.line(t.x, t.z).d < clr + 0.8 || q < 0.3) continue;
      stHash.add(key);
      const y = T.heightAt(t.x, t.z);
      if (T.waterAt?.(t.x, t.z) || E.occupied(t.x, t.z)) continue;
      stumps.push({ x: t.x, y, z: t.z, r: 0.08 + t.h * 0.012, char: sat(burnt * (0.5 + q2)), tall: 0.3 + 0.6 * q3 });
      continue;
    }
    const down = Math.atan2(-E.gz[t.k], -E.gx[t.k]),
      steep = Math.hypot(E.gx[t.k], E.gz[t.k]) > 0.35;
    const p =
      t.how === 'fire'
        ? 0.3
        : t.how === 'wind'
          ? t.ago < 12
            ? 0.7
            : 0.25
          : t.how === 'ava'
            ? 0.3
            : 0.12 * ss(40, 10, t.ago);
    if (q > p) continue;
    const asLog =
      t.how === 'wind'
        ? q2 < 0.75
        : t.how === 'ava'
          ? true
          : t.how === 'fire'
            ? t.ago > 25
              ? q2 < 0.6
              : q2 < 0.2
            : q2 < t.ago / 35;
    const form = t.how === 'fire' ? 'charred' : q3 < 0.6 ? 'broken' : 'normal';
    if (asLog) {
      if (counts.log < 320)
        tryLog(
          t,
          (t.how === 'wind' && !steep ? windYaw : steep || t.how === 'ava' ? down : windYaw) + gauss(R) * 0.35,
          t.h * (0.45 + 0.35 * q3),
          form,
        );
    } else if (counts.snag < 220) {
      const len = t.h * (form === 'broken' ? 0.5 + 0.3 * q3 : 0.95),
        y = seat(t.x, t.z, len);
      if (y !== null) addDead({ ...t, y }, 'snag', form, len, q3 * 6.283);
    }
  }
  easeHeroes(trees, L, S, shots);
  const free = (x, z, r, hmin = 0) => {
    const c = hidx(x, z),
      n = Math.ceil(r / HC);
    for (let j = -n; j <= n; j++)
      for (let i = -n; i <= n; i++)
        for (const o of hash[c + j * HN + i] || []) if (o.h > hmin && Math.hypot(o.x - x, o.z - z) < r) return false;
    return true;
  };
  const extra = slopeClumps({ E, L, T, tB, seat, blocks, free });
  for (const t of extra) splat(can, t.x, t.z, crownR(t.sp, t.h, 0.5) * 1.5 + 1, t.sp ? 0.9 : 0.55);
  for (const t of extra) {
    const v = 0.88 + 0.18 * ih((t.x * 8) | 0, (t.z * 8) | 0, 31),
      yaw = t.q * 6.2832;
    push({
      x: t.x,
      y: t.y,
      z: t.z,
      id: 0,
      species: SPECIES[t.sp],
      age: ageOf(t.age),
      height: t.h,
      yaw,
      tint: [v, v, v],
      hue: t.sp ? ih((t.z * 8) | 0, 7, 32) : 0.4 + 0.2 * t.q,
      vigor: 0.8,
      crowd: 0.6,
      form: 'normal',
      hero: false,
      radius: crownOut(t.sp, t.h, 0.36),
      openYaw: yaw,
    });
  }
  const farOut = far.map((t) => ({
    x: t.x,
    y: t.y,
    z: t.z,
    id: id++,
    species: SPECIES[t.sp],
    age: ageOf(t.age),
    height: t.h,
    yaw: R() * 6.2832,
    tint: [1, 1, 1],
    hue: hueOf(t, R()),
    vigor: 0.8,
    crowd: 0.6,
    form: 'normal',
    hero: false,
    radius: crownR(t.sp, t.h, 0.5) * t.widen,
    skip: true,
  }));
  for (const o of farOut) trees.push(o);
  //
  const apron = clearApron(T, L, shots);
  if (apron) {
    const drop = (a) => {
      let n = 0;
      for (const t of a) if (!(t.species ? apron.test(t) : apron.on(t.x, t.z))) a[n++] = t;
      a.length = n;
    };
    drop(trees);
    drop(stumps);
    drop(burntLogs);
    drop(E.ledges);
  }
  //
  const F = makeFooting(T),
    before = trees
      .filter((t) => !t.skip && can.inside(t.x, t.z))
      .map((t) => ({ x: t.x, z: t.z, h: t.height, sp: SPECIES.indexOf(t.species), hero: t.hero }));
  const sifted = siftFooting(F, E, trees);
  const groves =
    (ctx.param?.('fvista', 1) ?? 1)
      ? regroup(E, trees, {
          freed: sifted.steep + sifted.lone,
          dist,
          nearR,
          foot: F.near,
          apron: apron && ((t) => apron.test(t)),
          room: (x, y, z) => Math.min(E.hardRoom(x, y, z) - 0.5, E.room(x, y, z) - 3, fitCap(E, x, y, z) * 1.15),
          fits: (x, y, z, h, r) => !inFore(x, y, z, h, 'live') && !blocks(x, y, z, h, r),
        })
      : null;
  const edges =
    (ctx.param?.('fvista', 1) ?? 1)
      ? finishEdges(E, trees, {
          F,
          foot: F.near,
          fore: foreCap,
          apron: apron && ((t) => apron.test(t)),
          room: (x, y, z) => Math.min(E.hardRoom(x, y, z) - 0.5, E.room(x, y, z) - 3, fitCap(E, x, y, z) * 1.15),
          fits: (x, y, z, h, r, ledge) => !inFore(x, y, z, h, ledge ? 'ledge' : 'live') && !blocks(x, y, z, h, r),
        })
      : null;
  const gorgeFit = hasGorge(T)
    ? fitGorge(E, trees, [stumps, burntLogs, E.ledges], {
        at: await gorgeReader(T),
        backing: !!(ctx.param?.('fgorgeback', 1) ?? 1) && !!(ctx.param?.('fvista', 1) ?? 1),
        dist,
        nearR,
        foot: F.at,
        apron: apron && ((t) => apron.test(t)),
        fit: (x, y, z, h, r) => !inFore(x, y, z, h, 'live') && !blocks(x, y, z, h, r),
      })
    : null;
  if (ctx.param?.('fsecond', 1) ?? 1) {
    const gorgeKeep = gorgeFit
        ? (
            (I) => (x, z) =>
              I.inside(x, z)
          )(gorgeInside(T, await gorgeReader(T)))
        : null,
      dry = (x, z) => !gorgeKeep || !gorgeKeep(x, z);
    let nid = trees.reduce((m, t) => Math.max(m, t.id || 0), 0) + 1000;
    replantSecond(
      trees,
      {
        ground: (x, z) => T.heightAt(x, z),
        dist,
        nearR,
        foot: (x, z) => (dry(x, z) ? F.at(x, z) : 0),
        gorge: (x, z) => !dry(x, z),
        dark: (x, z) => E.vista.dark(x, z),
        id: () => ++nid,
        views: shots.map((s) => ({
          t0: s.t0,
          t1: s.t1,
          c: camera(keyAt(s, 0.5)),
          cams: [0.02, 0.25, 0.5, 0.75, 0.98].map((u) => camera(keyAt(s, u))),
        })),
        line: (x, z) => E.line(x, z),
        room: (x, y, z) => Math.min(E.hardRoom(x, y, z) - 0.5, E.room(x, y, z) - 3),
        fits: (x, y, z, h, r) => {
          const p = E.line(x, z),
            ry = p.y;
          return (
            dry(x, z) &&
            p.d > 10 &&
            E.G.inside(x, z) &&
            !T.waterAt?.(x, z) &&
            E.WD[E.G.idx(x, z)] >= 6 &&
            !E.occupied(x, z) &&
            !plumeClear(L, p.s, p.d, y + h - ry, r) &&
            !inFore(x, y, z, h, 'live') &&
            !blocks(x, y, z, h, r) &&
            !apron?.test({ x, y, z, height: h, radius: r, species: 'fir' })
          );
        },
      },
      ctx,
    );
    if (gorgeKeep) {
      let w = 0;
      const n0 = trees.length;
      for (const t of trees) if (t.hero || t.skip || !gorgeKeep(t.x, t.z)) trees[w++] = t;
      trees.length = w;
      gorgeFit.swept = n0 - w;
    }
  }
  //
  //
  let reworked = null,
    grownTrees = null;
  if (ctx.param?.('frework', 1) ?? 1) {
    grownTrees = trees
      .filter((t) => !t.skip)
      .map((t) => ({ x: t.x, y: t.y, z: t.z, height: t.height, species: t.species, hero: t.hero, seat: t.seat }));
    seatLedges(drawn, grownTrees);
    const I = gorgeFit ? gorgeInside(T, await gorgeReader(T)) : null,
      dry = (x, z) => !I || !I.inside(x, z);
    reworked = rework(
      E,
      trees,
      {
        dist,
        foot: (x, z) => (dry(x, z) ? F.at(x, z) : 0),
        low: (x, y, z, h, r) =>
          dry(x, z) &&
          !T.waterAt?.(x, z) &&
          !E.occupied(x, z) &&
          (T.rockAt?.(x, z) ?? 0) < 0.7 &&
          E.line(x, z).d > 10 &&
          !inFore(x, y, z, h, 'ledge') &&
          !blocks(x, y, z, h, r),
        fits: (x, y, z, h, r) => {
          const p = E.line(x, z);
          return (
            dry(x, z) &&
            p.d > 10 &&
            E.G.inside(x, z) &&
            !T.waterAt?.(x, z) &&
            E.WD[E.G.idx(x, z)] >= 6 &&
            !E.occupied(x, z) &&
            !plumeClear(L, p.s, p.d, y + h - p.y, r) &&
            !inFore(x, y, z, h, 'live') &&
            !blocks(x, y, z, h, r) &&
            !apron?.test({ x, y, z, height: h, radius: r, species: 'fir' })
          );
        },
      },
      ctx,
    );
  }
  let canopy = null;
  if (grownTrees && (ctx.param?.('canopy', 1) ?? 1)) {
    const I = gorgeFit ? gorgeInside(T, await gorgeReader(T)) : null,
      dry = (x, z) => !I || !I.inside(x, z);
    canopy = await canopyPass(
      E,
      trees,
      {
        dist,
        nearR,
        foot: (x, z) => (dry(x, z) ? F.at(x, z) : 0),
        gorge: (x, z) => !dry(x, z),
        fore: foreCap,
        fits: (x, y, z, h, r) => {
          const p = E.line(x, z),
            s = p.s,
            d = p.d,
            ry = p.y;
          return (
            dry(x, z) &&
            d > 10 &&
            E.G.inside(x, z) &&
            !T.waterAt?.(x, z) &&
            E.WD[E.G.idx(x, z)] >= 6 &&
            !E.occupied(x, z) &&
            !plumeClear(L, s, d, y + h - ry, r) &&
            !inFore(x, y, z, h, 'live') &&
            !blocks(x, y, z, h, r) &&
            !apron?.test({ x, y, z, height: h, radius: r, species: 'fir' })
          );
        },
      },
      ctx,
    );
  }
  const mark = (x, z, sp, h, hero, sg) => {
    if (sp < 0 || !can.inside(x, z)) return;
    const r = crownR(sp, h, 0.5);
    splat(can, x, z, r * 1.5 + 1, sg * (sp ? 0.9 : 0.55));
    if (sp === 0 && h > 5)
      splat(lit, x + E.wind[0] * h * 0.15, z + E.wind[1] * h * 0.15, r * 1.8 + 2, sg * (hero ? 1.6 : 0.6));
  };
  for (const t of before) mark(t.x, t.z, t.sp, t.h, t.hero, -1);
  for (const t of grownTrees || trees) if (!t.skip) mark(t.x, t.z, SPECIES.indexOf(t.species), t.height, t.hero, 1);
  for (const M of [can, lit]) for (let i = 0; i < M.d.length; i++) if (M.d[i] < 0) M.d[i] = 0;
  counts.snag = trees.filter((t) => t.species === 'snag').length;
  __g?.span({ can, wide, lit }, { stumps, burntLogs, nearR, hand, canopy, grownTrees });
  const fieldAt = (F) => (x, z) => (E.G.inside(x, z) ? F.at(x, z) : 0);
  last = {
    E,
    trees,
    api: {
      burnAt: fieldAt(E.F.burn),
      canopyAt,
      litterAt: (x, z) => (lit.inside(x, z) ? sat(lit.at(x, z)) : 0),
      avalancheAt: fieldAt(E.F.ava),
      moistAt: (x, z) => (E.G.inside(x, z) ? E.F.moist.at(x, z) : 0.5),
      clearedAt: fieldAt(E.F.clear),
      gladeAt: fieldAt(E.F.sod),
      stumps,
      burntLogs,
      ledges: E.ledges,
      roomAt: (x, z) => E.hardRoom(x, T.heightAt(x, z), z),
      growMs: performance.now() - t0,
      farStart: nearR,
      ...(hand ? { farEnd: hand } : {}),
    },
  };
  last.api.stats = {
    framing: trees.filter((t) => t.framing).length,
    total: trees.length,
    near: trees.filter((t) => !t.skip).length,
    far: trees.filter((t) => t.skip).length,
    sifted,
    ...(reworked ? { reworked } : {}),
    ...(canopy ? { canopy: canopy.stats } : {}),
    ...(groves ? { groves } : {}),
    ...(gorgeFit ? { gorgeFit } : {}),
    ...(edges ? { edges } : {}),
    ...counts,
    stumps: stumps.length,
    chutes: E.chutes.length,
    vistas: E.vista.views.length,
    shoulders: E.vista.shoulders.length,
    ledge: E.ledgeTrees,
    benches: E.benchTrees,
    slope: extra.length,
    ...(apron ? { apron: apron.out } : {}),
  };
  if (canopy?.api) Object.assign(last.api, canopy.api);
  if (grownTrees) {
    last.api.coverTrees = grownTrees;
    const fl = drawn.floor;
    if (fl?.addTrees) {
      const add = fl.addTrees;
      fl.addTrees = (f) => add.call(fl, f?.coverTrees ? { trees: f.coverTrees } : f);
    }
  }
  seatLedges(drawn, trees);
  __adapt.markKept(last);
  __g?.mark(last);
  __g?.dress(last);
  await dressForest(ctx, last);
  __g?.dressed(last);
  __g?.grown(last);
  return trees;
}
async function __bgRestore(ctx, __g, t0, drawn, L, T, shots) {
  const E = __g.E,
    trees = __g.trees;
  let { stumps, burntLogs, nearR, hand, canopy, grownTrees } = __g.vars;
  const canN = 512;
  const can = new Field(canN, 512);
  const lit = new Field(canN, 512);
  const wide = new Field(E.N, E.HALF);
  __g.fill({ can, wide, lit });
  const canopyAt = (x, z) =>
    can.inside(x * 1.02, z * 1.02)
      ? 1 - Math.exp(-1.3 * can.at(x, z))
      : E.G.inside(x, z)
        ? sat(wide.at(x, z) * 1.3)
        : 0;
  const fieldAt = (F) => (x, z) => (E.G.inside(x, z) ? F.at(x, z) : 0);
  last = {
    E,
    trees,
    api: {
      burnAt: fieldAt(E.F.burn),
      canopyAt,
      litterAt: (x, z) => (lit.inside(x, z) ? sat(lit.at(x, z)) : 0),
      avalancheAt: fieldAt(E.F.ava),
      moistAt: (x, z) => (E.G.inside(x, z) ? E.F.moist.at(x, z) : 0.5),
      clearedAt: fieldAt(E.F.clear),
      gladeAt: fieldAt(E.F.sod),
      stumps,
      burntLogs,
      ledges: E.ledges,
      roomAt: (x, z) => E.hardRoom(x, T.heightAt(x, z), z),
      growMs: performance.now() - t0,
      farStart: nearR,
      ...(hand ? { farEnd: hand } : {}),
    },
  };
  last.api.stats = __g.stats;
  if (canopy?.api) Object.assign(last.api, canopy.api);
  if (grownTrees) {
    last.api.coverTrees = grownTrees;
    const fl = drawn.floor;
    if (fl?.addTrees) {
      const add = fl.addTrees;
      fl.addTrees = (f) => add.call(fl, f?.coverTrees ? { trees: f.coverTrees } : f);
    }
  }
  __g.mark(last);
  __g.dress(last);
  await dressForest(ctx, last);
  __g.dressed(last);
  return __g.done(last);
}

export function forestApi(trees, ctx) {
  __adapt.adopt(last, trees, ctx);
  if (last?.trees === trees) __adapt.fillTrees(trees, ctx?.terrain, ctx);
  return last?.trees === trees ? last.api : { burnAt: () => 0, canopyAt: () => 0 };
}

export async function initStands(ctx, trees) {
  __adapt.adopt(last, trees, ctx);
  if (last?.trees !== trees) return {};
  const E = last.E;
  await __bg.later(ctx, E, 'wildLater', last, async (ctx) => {
    if (E.wildLater) await E.wildLater(ctx, last.api);
  });
  __bg.settle(ctx, trees);
  const wallTidied = __wt.settle(ctx, trees);
  const fanCut = clearFanTrees(ctx, trees);
  const groveDone = groveTrees(ctx, trees, E, last.api);
  const altCut = clearAltTrees(ctx, trees);
  const mixDone = mixTrees(ctx, trees);
  if (!ctx.baking) {
    //
    const f0 = (ctx.layout.trainFrontS?.(0) ?? -130) - 60,
      f1 = (ctx.layout.trainFrontS?.(ctx.layout.DURATION || 35) ?? 100) + 30;
    const near = trees
      .filter((t) => !t.skip && t.species !== 'log' && t.species !== 'snag' && t.height > 5)
      .map((t) => {
        const p = E.line(t.x, t.z);
        return { t, s: p.s, d: p.d };
      })
      .filter((o) => o.t.hero || (o.s > f0 && o.s < f1 && o.d < 40))
      .sort((a, b) => b.t.hero - a.t.hero || a.d - b.d)
      .slice(0, 160);
    const tag = (t, i) => {
      if (ctx.physicsLater)
        ctx.physicsLater(() => {
          t.plant = i;
        });
      else t.plant = i;
      return i;
    };
    ctx.contributePhysics?.((desc) => {
      const at = new Map();
      if (desc.plants && !Array.isArray(desc.plants)) return;
      desc.plants ||= [];
      const claimed = new Set();
      for (const { t } of near) {
        const spec = { kind: 'tree', position: [t.x, t.y, t.z], height: t.height, radius: t.radius };
        if (t.hero) {
          //
          const i = desc.plants.findIndex(
            (p, j) => p.kind === 'tree' && !claimed.has(j) && Math.hypot(p.position[0] - t.x, p.position[2] - t.z) < 15,
          );
          Object.assign(spec, { shed: t.sheds ? 10 : 0, shedKind: 'needle', shedByTrain: true });
          if (i >= 0) {
            desc.plants[i] = { ...desc.plants[i], ...spec };
            at.set(t, tag(t, i));
            claimed.add(i);
            continue;
          }
        } else if (t.species === 'larch' && t.height > 12) Object.assign(spec, { shed: 0.6, shedKind: 'needle' });
        at.set(t, tag(t, desc.plants.push(spec) - 1));
        claimed.add(at.get(t));
      }
      //
      for (const p of desc.plants)
        if (p.kind === 'tree' && !near.some((o) => desc.plants[at.get(o.t)] === p) && p.shedByTrain) p.shed = 0;
    });
    ctx.physicsReady?.(
      near.map((o) => o.t),
      ['x', 'y', 'z', 'height', 'radius', 'hero', 'sheds', 'species'],
    );
  }
  return farLayer(
    ctx,
    trees.filter((t) => t.skip),
    E,
  );
}
