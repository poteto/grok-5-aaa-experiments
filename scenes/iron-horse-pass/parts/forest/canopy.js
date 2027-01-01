import * as __adapt from '../../core/eng/adapt.js';
import * as __stale from '../../core/lit/stale.js';
//
//
//
//
//
//
//
//
import { clamp, sat, mix, ss, ih, vn } from './snoise.js';
import { SPECIES, crownOut } from './grow.js';
import { camera, keyAt } from './vista.js';
import { canopyMaps } from './canopylight.js';
import { wildPass } from './wild.js';

export const CANOPY = { floor: 1, under: 900 };

const LAYERS = ['emergent', 'canopy', 'subcanopy', 'regen'];
const ageOf = (a) =>
  a < 15
    ? mix(0.05, 0.2, a / 15)
    : a < 60
      ? mix(0.2, 0.58, (a - 15) / 45)
      : a < 160
        ? mix(0.58, 0.84, (a - 60) / 100)
        : mix(0.84, 1, sat((a - 160) / 200));

export async function canopyPass(E, trees, H, ctx) {
  const t0 = performance.now(),
    P = (k, d) => {
      const v = +(ctx.param?.(k, d) ?? d);
      return Number.isFinite(v) ? v : d;
    };
  const T = E.T,
    stats = { dropped: 0, kept: 0, added: 0, refused: 0 };
  if (globalThis.__canopyProbe) {
    await globalThis.__canopyProbe(E, trees, H, ctx);
    return null;
  } //
  let D = null;
  if (P('cnsim', 1) && ctx.loadAsset && ctx.unpack) {
    try {
      const b = await ctx.loadAsset('forest-canopy-sim.bin', true);
      if (b) D = ctx.unpack(b);
    } catch (e) {
      console.warn('canopy:', e);
    }
  }
  D = __stale.canopyFit(ctx, D, trees, SPECIES);
  const under = [];
  if (D) {
    const M = D.meta,
      dec = (X, Z, Hh, A, i) => {
        const o = i * 8,
          f = A[o],
          an = (A[o + 4] / 255) * 6.2832;
        return {
          x: M.X0 + (X[i] / 65535) * M.W,
          z: M.Z0 + (Z[i] / 65535) * M.D,
          h: Hh[i] / 100,
          sp: f & 3,
          layer: (f >> 2) & 3,
          founder: !!(f & 16),
          gap: !!(f & 32),
          snag: !!(f & 64),
          age: (A[o + 1] / 255) * 300,
          crowd: A[o + 2] / 255,
          edge: A[o + 3] / 255,
          ox: Math.cos(an),
          oz: Math.sin(an),
          shade: A[o + 5] / 255,
          sky: A[o + 6] / 255,
          g: A[o + 7] / 255,
        };
      };
    //
    const C = 16,
      cells = new Map(),
      key = (i, j) => (i + 1000) * 4000 + j + 1000;
    const byId = new Map();
    let nid = 0;
    for (const t of trees) {
      if (t.id > nid) nid = t.id;
      if (t.skip || t.scrub || t.hero || t.framing || !SPECIES.includes(t.species)) continue;
      byId.set(t.id, t);
      if (t.height < 5) continue;
      const k = key(Math.floor(t.x / C), Math.floor(t.z / C));
      let l = cells.get(k);
      if (!l) cells.set(k, (l = []));
      l.push(t);
    }
    nid += 2000;
    const nearest = (x, z) => {
      const ci = Math.floor(x / C),
        cj = Math.floor(z / C);
      let best = null,
        bd = 1e9;
      for (let r = 1; r <= 4 && !best; r += 3)
        for (let j = -r; j <= r; j++)
          for (let i = -r; i <= r; i++)
            for (const t of cells.get(key(ci + i, cj + j)) || []) {
              const d = (t.x - x) ** 2 + (t.z - z) ** 2;
              if (d < bd) {
                bd = d;
                best = t;
              }
            }
      return best;
    };
    const late = E.shots?.length ? camera(keyAt(E.shots.at(-1), 0.5)) : null;
    const drop = new Set(D.drop),
      out = [];
    const tag = (t, s) => {
      t.layer = LAYERS[s.layer];
      t.crowding = s.crowd;
      t.edgeDir = [s.ox, s.oz];
      t.edgeAmt = s.edge;
      t.canopyShade = s.shade;
      t.canopyLight = s.sky;
      return t;
    };
    for (let i = 0; i < M.n; i++) {
      const s = dec(D.x, D.z, D.h, D.a, i),
        sp = SPECIES[s.sp];
      const f = D.fid[i] ? byId.get(D.fid[i]) : null;
      if (f && Math.abs(f.x - s.x) < 0.5 && Math.abs(f.z - s.z) < 0.5) {
        drop.delete(f.id);
        stats.kept++;
        f.radius = (f.radius || f.height * 0.16) * Math.pow(s.h / f.height, 0.8);
        f.height = s.h;
        if (f.species !== sp) {
          f.species = sp;
          f.form = 'normal';
          f.hue = s.sp ? ih(f.id, 5, 91) : 0.45;
        }
        f.crowd = mix(f.crowd ?? 0.5, 0.35 + 0.6 * s.crowd, 0.6);
        if (s.snag) {
          f.species = 'snag';
          f.form = 'snag';
          f.vigor = 0;
        }
        tag(f, s);
        continue;
      }
      const y = T.heightAt(s.x, s.z);
      let h = Math.min(s.h, E.hardRoom(s.x, y, s.z) - 0.5);
      if (h < 3 || !(H.foot(s.x, s.z) > 0.15) || !H.fits(s.x, y, s.z, h, h * 0.13)) {
        stats.refused++;
        continue;
      }
      const tp = nearest(s.x, s.z),
        id = nid++,
        q = (k) => ih(id, k, 613);
      const crowd = clamp(0.3 + 0.65 * s.crowd + 0.15 * (q(1) - 0.5), 0.2, 0.95);
      const v = clamp(0.75 + 0.45 * s.sky + 0.2 * (q(2) - 0.5), 0.6, 1.3);
      const openYaw = Math.atan2(-s.oz, s.ox);
      const t = {
        x: s.x,
        y: y - 0.2,
        z: s.z,
        id,
        species: sp,
        age: ageOf(s.age),
        height: h,
        yaw: q(3) * 6.2832,
        tint: [v, v, v],
        hue: s.sp
          ? q(4)
          : clamp(0.45 + 0.12 * vn(s.x / 30, s.z / 30, 55) + 0.2 * (q(4) - 0.5) - (s.age < 50 ? 0.05 : 0), 0.1, 0.9),
        vigor: clamp(0.55 + 0.4 * s.g, 0.4, 1),
        crowd,
        form: 'normal',
        hero: false,
        radius: crownOut(s.sp, h, crowd * 0.6),
        openYaw,
        edge: s.edge,
      };
      if (s.snag) {
        t.species = 'snag';
        t.form = 'snag';
        t.vigor = 0;
      }
      if (late && (tp?.s2 || H.dist(s.x, s.z) > 120)) {
        t.s2 = 1;
        t.s2face = tp?.s2face ?? late.az;
        t.second = true;
        if (tp?.s2w) t.s2w = tp.s2w;
        t.lean = 0.01 + 0.05 * q(6) * q(6) + 0.03 * s.edge;
        t.leanYaw = Math.atan2(s.oz, s.ox) + (q(7) - 0.5);
      } else if (tp?.s2face !== undefined) {
        t.s2face = tp.s2face;
        t.s2 = 0;
      }
      out.push(tag(t, s));
      stats.added++;
    }
    let w = 0;
    for (const t of trees) {
      if (!t.skip && drop.has(t.id) && byId.get(t.id) === t) {
        stats.dropped++;
        continue;
      }
      trees[w++] = t;
    }
    trees.length = w;
    for (const t of out) trees.push(t);
    const nu = P('cnunder', CANOPY.under);
    for (let i = 0; i < (M.u || 0); i++) {
      const s = dec(D.ux, D.uz, D.uh, D.ua, i);
      s.y = T.heightAt(s.x, s.z);
      //
      if (i < nu && s.h > 2.5 && late && H.foot(s.x, s.z) > 0.15 && H.fits(s.x, s.y, s.z, s.h, 0.8)) {
        const tp = nearest(s.x, s.z),
          id = nid++,
          q = (k) => ih(id, k, 613),
          h = s.h;
        trees.push(
          tag(
            {
              x: s.x,
              y: s.y - 0.15,
              z: s.z,
              id,
              species: SPECIES[s.sp],
              age: ageOf(s.age),
              height: h,
              yaw: q(3) * 6.2832,
              tint: [0.9, 0.9, 0.9],
              hue: s.sp ? q(4) : 0.4,
              vigor: 0.7,
              crowd: 0.4,
              form: 'normal',
              hero: false,
              radius: crownOut(s.sp, h, 0.3),
              openYaw: Math.atan2(-s.oz, s.ox),
              edge: 0.6,
              s2: 1,
              s2face: tp?.s2face ?? late.az,
              second: true,
              lean: 0.03,
              ...(tp?.s2w ? { s2w: tp.s2w } : {}),
            },
            s,
          ),
        );
        stats.added++;
        continue;
      }
      under.push(s);
    }
  }
  __adapt.markGrown(trees);
  const wild = await wildPass(E, trees, H, ctx);
  if (wild) stats.wild = wild;
  const api = { canopyUnder: under };
  if (P('cnfloor', CANOPY.floor)) {
    __adapt.markMapped(trees, api);
    const maps = canopyMaps(E, trees, under, P);
    api.canopyMaps = maps;
    api.canopyLightAt = (x, z) => maps.at(x, z);
  }
  stats.under = under.length;
  stats.ms = Math.round(performance.now() - t0);
  return { stats, api };
}
