//
//
import { shelfTrees as ledgeTrees } from '../shelf/index.js';
import { camera } from '../vista.js';
import { crownOut } from '../grow.js';
import { treeSeat, hasSeams } from '../seams.js';
import { clamp, sat, mix, ih, vn } from '../snoise.js';
import { speciesOn } from '../fir/set.js';
import { LATE } from './late.js';
import { gunzip, unpack } from '../../../core/util.js';
import { seamDist } from '../../../world/geo/forge-seam.js';
import { growLayout, LAYOUT } from './layout.js';
import { moreDark, trimNear } from './accents.js';
import { treeCast, farCast } from './cast.js';
import { ascCast } from './grade.js';
import { MUTE_K } from './mute.js';

//
const MEM =
  typeof window !== 'undefined' && typeof fetch === 'function'
    ? await fetch(new URL('../../../assets/forest-ascent-memory.bin', import.meta.url))
        .then(async (r) => (r.ok ? unpack(await gunzip(await r.arrayBuffer())) : null))
        .catch((e) => {
          console.warn('ascent forest:', e);
          return null;
        })
    : null;
export function memoryOf(m) {
  if (!m?.d) return null;
  const { x0, z0, c, nx, nz } = m.meta,
    d = m.d,
    o = [0, 0, 0, 0];
  return (x, z) => {
    const fx = clamp((x - x0) / c - 0.5, 0, nx - 1.001),
      fz = clamp((z - z0) / c - 0.5, 0, nz - 1.001),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = (j * nx + i) * 4;
    for (let q = 0; q < 4; q++)
      o[q] =
        ((d[k + q] * (1 - u) + d[k + 4 + q] * u) * (1 - v) +
          (d[k + nx * 4 + q] * (1 - u) + d[k + nx * 4 + 4 + q] * u) * v) /
        255;
    return o;
  };
}

//
export const lateViews = () => LATE.map((r) => camera({ p: r.slice(2, 5), q: r.slice(5, 8), fov: r[1], t: r[0] }));

const SPI = { larch: 0, fir: 1, spruce: 2 };

export function shelfTrees(ctx, trees, E, api) {
  const P = (k, d) => {
    const v = +(ctx.param?.(k, d) ?? d);
    return Number.isFinite(v) ? v : d;
  };
  let before;
  try {
    before = ledgeTrees(ctx, trees, E, api);
  } catch (e) {
    console.warn('ascent forest: ledge pass', e);
  }
  if (!P('ascf', 1)) return before;
  const t0 = performance.now(),
    T = ctx.terrain,
    L = ctx.layout,
    Q = api.valley,
    H = Q?.groundAt || T.baseHeightAt || T.heightAt;
  const O = {};
  for (const k in LAYOUT) O[k] = P('ascf_' + k, LAYOUT[k]);
  O.cast *= Math.min(0.8, MUTE_K * 1.6);
  if (P('headroom', 1) <= 0) {
    O.full *= 0.6;
    O.close *= 0.6;
    O.closeC *= 0.5;
    O.cut *= 1.3;
  }
  const memory = memoryOf(MEM || globalThis.__ascMem),
    late = lateViews();
  const areas = [];
  for (const a of L.VIEW_AREAS || [])
    for (const g of a.regions || [a.region]) {
      if (!g?.center || g.center[0] > -40) continue;
      const to = a.subject?.center
        ? [a.subject.center]
        : (a.subject?.track || []).filter((_, i) => i % 3 === 0).map((k) => k.slice(1));
      areas.push({ from: g.center, to, r: (g.radius || 5) + 2 });
    }
  const seat = hasSeams(ctx) ? (t) => treeSeat(ctx, { x: t.x, y: t.y - 0.4, z: t.z, height: t.h }) : null;
  const res = growLayout({
    H,
    L,
    O,
    memory,
    late,
    areas,
    seat,
    cover: Q?.coverAt ? (x, z) => Q.coverAt(x, z) : null,
    water: T.waterAt ? (x, z) => !!T.waterAt(x, z) : null,
    works: ctx.works?.footprintAt ? (x, z) => ctx.works.footprintAt(x, z) : null,
  });
  //
  let w = 0,
    cut = 0;
  const taken = new Set();
  for (const t of trees) {
    if (t.x < -60) {
      const o = res.owns(t.x, t.z);
      if (o < 1 && seamDist(t.x, t.z) < 0 && res.wet(t.x, t.z)) {
        cut++;
        continue;
      }
      if (o > 0 && (o >= 1 || ih(t.id | 0, 5, 991) < o)) {
        cut++;
        continue;
      }
      //
      if (
        t.x > -800 &&
        seamDist(t.x, t.z) < 0 &&
        (res.onWorks(t.x, t.z, 1) ||
          t.height > res.guard(t.x, t.y, t.z, 2) ||
          (t.x > -500 && t.height > res.room(t.x, t.y, t.z, 'stand') + 4) ||
          t.height > res.riverRoom(t.x, t.y, t.z, 2))
      ) {
        cut++;
        continue;
      }
    }
    if (t.id >= 2e6 && t.id < 3e6) taken.add(t.id);
    trees[w++] = t;
  }
  trees.length = w;
  //
  //
  const idOf = (t) => {
    let id = 2001000 + (t.key % 998000);
    while (taken.has(id)) id = 2001000 + ((id - 2001000 + 7919) % 998000);
    taken.add(id);
    return id;
  };
  //
  const list = res.trees,
    closeOn = speciesOn(ctx, 'larch'),
    firOn = speciesOn(ctx, 'conifer');
  for (const t of list) {
    let lp = 0;
    t.lv = null;
    if (t.c.lw > 0 || t.c.kind !== 'stand')
      for (const c of late) {
        const q = c.proj(t.x, t.y + t.h / 2, t.z);
        if (q && Math.abs(q.x) < 1.05 && Math.abs(q.y) < 1.05) {
          const p = (t.h * 540) / (c.th * q.w);
          if (p > lp) {
            lp = p;
            t.lv = c;
          }
        }
      }
    t.lp = lp;
    //
    const own = t.px * (0.3 + 0.7 * t.vis),
      giltW = t.gold && memory && lp > 22 ? memory(t.x, t.z)[2] : 0;
    t.merit =
      Math.max(own, lp * (t.gold ? 0.6 + 0.5 * giltW : 0.5)) * (0.75 + 0.5 * ih(t.c.id, 4, 55)) +
      (t.c.kind === 'pier' ? 200 : t.c.kind === 'crest' && t.px > 20 ? 15 : 0) +
      (t.gold && t.px > 20 ? 8 * (t.c.right || 0) + 6 * (t.c.in || 0) : 0) +
      (t.c.lining && t.px > 20 ? 10 : 0);
    if (t.c.kind === 'isle' || t.c.kind === 'alder') t.merit += 1000;
    if (t.c.kind === 'hill') t.merit *= t.c.layer === 1 ? 1.5 : 1.1;
    if (t.accent || t.glow) t.merit += 500;
  }
  list.sort((a, b) => b.merit - a.merit || a.key - b.key);
  let nFull = 0,
    nL = 0,
    nC = 0,
    nG = 0,
    nA = 0,
    nS = 0;
  const face0 = res.LV[res.LV.length >> 1].v;
  const nears = [];
  for (const t of list) {
    const sp = t.gold || t.alder ? 'larch' : t.r2 < 0.6 ? 'spruce' : 'fir',
      i = SPI[sp],
      h = t.h,
      c = t.c,
      id = idOf(t);
    const y = t.sy ?? t.y - 0.4,
      ch = ih(c.id, 1, 55),
      cw = ih(c.id, 2, 55);
    const r4 = ih(id, 7, 56),
      r5 = ih(id, 8, 56),
      r6 = ih(id, 9, 56);
    //
    const own = c.kind === 'hill',
      edge = own ? c.edge > 0.5 : c.kind !== 'stand' || c.edge > 0.4;
    const vary = c.big || (c.kind === 'stand' ? 0 : 0.7);
    const wid = clamp(
      1 +
        (0.44 + 0.12 * vary) * (r4 + r5 - 1) +
        0.16 * (ih(c.id, 3, 55) - 0.5) +
        (edge ? 0.06 : -0.02) -
        0.014 * clamp(h - 13, -9, 7),
      0.7,
      1.42,
    );
    //
    const lr = 0.18 + 0.16 * vary,
      lean = r6 < lr ? 0.07 + (0.11 * r6) / lr : 0.005 + 0.05 * t.r2 * t.r2;
    if (t.alder) {
      if (!closeOn) continue;
      const v = t.view || face0,
        face = Math.atan2(v.p[2] - t.z, v.p[0] - t.x),
        tree = t.alder > 3;
      nA++;
      trees.push({
        x: t.x,
        y: y - 0.1,
        z: t.z,
        id,
        species: 'larch',
        age: 0.2,
        height: h,
        yaw: 0,
        tint: [1, 1, 1],
        hue: sat(0.5 + 0.6 * vn(t.x / 25, t.z / 25, 781) + 0.4 * (t.r3 - 0.5)),
        vigor: 0.8,
        crowd: 0.5,
        form: 'normal',
        hero: false,
        radius: h * (tree ? 0.28 : 0.6),
        s2: 2,
        s2face: face + Math.PI,
        second: true,
        lean: tree ? 0.04 + 0.1 * r6 : 0,
        leanYaw: r5 * 6.283,
        s2w: 0.2,
        seat: true,
        wild: 1,
        crowding: 0.6,
        layer: 'regen',
        canopyLight: 0.8,
        asc: t.alder,
        ascFace: face,
        ascLift: 0.5 * (1 - t.lt),
      });
      continue;
    }
    const full = nFull < O.full && t.merit > O.cut,
      lowT = c.kind === 'isle' || c.kind === 'alder';
    //
    //
    const r7 = ih(id, 10, 56),
      odd = r7 < 0.05 ? -0.42 : r7 > 0.94 ? 0.4 : 0;
    const hue = i
      ? sat(0.5 + 0.6 * (ch - 0.5) + 0.4 * (t.r3 - 0.5))
      : clamp(
          (c.stage !== undefined
            ? 0.5 + 0.9 * (c.stage - 0.5) + 0.2 * (ch - 0.5)
            : 0.5 + 0.4 * (ch - 0.5) + 0.25 * vn(t.x / 60, t.z / 60, 791)) +
            0.32 * (t.r3 - 0.5) +
            odd -
            (h < 8 ? 0.08 : 0),
          0.01,
          0.99,
        );
    const shade = c.shade || 0;
    if (!full) {
      trees.push({
        x: t.x,
        y: y - 0.6,
        z: t.z,
        id,
        species: sp,
        age: 0.6,
        height: h,
        yaw: t.r1 * 6.283,
        tint: [1, 1, 1],
        hue: i
          ? hue
          : O.cast > 0 && t.px > 8
            ? clamp(0.25 + 0.5 * hue + 0.2 * farCast(c, res.eye, O.cast), 0.05, 0.95)
            : 0.25 + 0.5 * hue,
        vigor: 0.8,
        crowd: 0.6,
        form: 'normal',
        hero: false,
        radius: h * (i ? 0.225 : 0.25) * wid,
        skip: true,
        h0: h,
        s2f: 0,
        ...(t.lt < 0.5 ? { fill: 0.3 } : {}),
      });
      continue;
    }
    nFull++;
    const v = t.view || t.lv || face0,
      face = Math.atan2(v.p[2] - t.z, v.p[0] - t.x);
    const open = Math.atan2(t.z - c.z, t.x - c.x);
    //
    const leanYaw = r6 < lr ? face + (r5 < 0.5 ? 1.57 : -1.57) + (t.r1 - 0.5) : open;
    const o = {
      x: t.x,
      y,
      z: t.z,
      id,
      species: sp,
      age: clamp(0.2 + h / 35, 0.1, 1),
      height: h,
      yaw: t.r1 * 6.2832,
      tint: [1, 1, 1],
      hue,
      vigor: 0.8,
      crowd: edge ? 0.35 : 0.65,
      form: 'normal',
      hero: false,
      radius: crownOut(i, h, 0.4),
      openYaw: -open,
      edge: edge ? 0.6 : 0.15,
      s2: 2,
      s2face: face + Math.PI,
      second: true,
      lean,
      leanYaw,
      s2w: 0.15,
      seat: true,
      wild: 1,
      clump: 2000000 + (c.id % 1000000),
      crowding: edge ? 0.45 : 0.8,
      layer: c.kind === 'regen' || lowT ? 'regen' : h > O.h * 1.1 ? 'emergent' : h < O.h * 0.7 ? 'subcanopy' : 'canopy',
      canopyLight: 0.7 + 0.25 * t.r3,
    };
    //
    const big = t.px * (0.4 + 0.6 * t.vis) * (0.7 + 0.6 * ih(c.id, 5, 55)),
      special = c.kind === 'pier' || c.kind === 'seam' || c.kind === 'arch' || !!t.accent || !!t.glow;
    const near =
      !i &&
      nL < O.close &&
      ((h > 4 && (big > (own ? 31 : 42 - 10 * (c.right || 0)) || special || (c.lining && big > 24))) || lowT);
    //
    const gilt = !near && !i && nG < O.gilt && h > 8 && t.lp > 24 && memory && memory(t.x, t.z)[2] > 0.1 + 0.5 * t.r2;
    //
    const snag = !lowT && !special && !gilt && h > 8 && t.px > 25 && t.px < 140 && ih(id, 11, 56) < 0.006 && nS < 30;
    if (snag) {
      nS++;
      Object.assign(o, { species: 'snag', form: 'snag', cls: 'snag', dress: 1 });
      delete o.canopyLight;
    } else if (near || gilt) {
      if (near) nL++;
      else nG++;
      const gt = c.g ? c.g.c : cw,
        gorge = c.kind === 'arch' || c.kind === 'pier';
      o.asc = edge || r4 < 0.35 * vary ? 2 : 1;
      o.ascFace = face;
      o.tone = 0.86 + 0.28 * mix(cw, gt, 0.5) + (t.rank > 0 ? 0.06 : 0);
      o.ascW = mix(1, wid, 0.6 + 0.4 * vary);
      if (c.g && c.stage === undefined) o.hue = clamp(mix(hue, c.g.a * 0.6 + gt * 0.4, 0.25), 0.01, 0.99);
      o.ascDim = near ? Math.min(1, 0.35 * (1 - t.vis) + (t.rank < 0 ? 0.1 : 0) + shade) : 0;
      o.ascR = t.rank || 0;
      o.ascPx = Math.round(t.px);
      o.ascOcc = +(0.6 * (1 - t.vis)).toFixed(2);
      o.ascLift = Math.max(gorge ? 0.4 : 0, 0.4 * (1 - t.lt));
      o.s2w = near ? 0.3 * clamp((70 - t.px) / 40, 0, 1) : 0.35;
      if (t.lt < 0.6) o.ascSun = 0.3;
      //
      if (near && !t.glow) {
        t.o = o;
        t.nr = 1;
        nears.push(t);
      }
      if (t.glow)
        Object.assign(
          o,
          t.glow === 1
            ? { asc: 1, ascFull: 1, hue: 0.55, tone: 1.15, ascDim: 0, ascLift: 0.4, ascOcc: 0, ascW: 1.1, lean: 0.02 }
            : { ascFull: 0.5, hue: 0.6 + 0.2 * t.r3, tone: 1.0, ascDim: 0.25, ascLift: 0.4 },
        );
    } else if (
      i &&
      firOn &&
      nC < O.closeC &&
      ((h > 4 && (big > (own ? 30 : 40) || special || (c.lining && big > 28))) || lowT)
    ) {
      nC++;
      o.s2w = 0.15 + 0.15 * clamp((70 - t.px) / 40, 0, 1);
      if (t.lt < 0.6 || c.kind === 'arch') o.s2cal = 0.2;
      o.ascR = t.rank || 0;
      o.ascDim = Math.min(1, 0.6 * (1 - t.vis) + shade);
      o.ascPx = Math.round(t.px);
      o.ascOcc = +(0.6 * (1 - t.vis)).toFixed(2);
      o.asc = edge || r4 < 0.4 * vary ? 2 : 1;
      o.ascFace = face;
      o.ascW = mix(1, wid, 0.7 + 0.3 * vary);
      t.o = o;
      if (t.accent)
        Object.assign(o, {
          species: 'spruce',
          asc: 1,
          ascFull: 1,
          ascDim: 0.2,
          ascOcc: 0,
          ascW: 1.2 + 0.15 * r4,
          lean: Math.min(lean, 0.04),
        });
    } else {
      o.dress = 1;
      o.s2w = clamp(0.2 + (c.d - 300) / 600, 0.2, 0.9);
      delete o.canopyLight;
      const q = t.r3;
      if (i)
        o.cls =
          h < 5.5
            ? 'sap'
            : h < 10
              ? q < 0.45
                ? 'under'
                : q < 0.8
                  ? 'young'
                  : 'open'
              : q < 0.07 + (edge ? 0.06 : 0)
                ? 'hurt'
                : q < 0.2
                  ? 'sparse'
                  : q < 0.38
                    ? 'old'
                    : q < 0.46
                      ? 'bare'
                      : edge
                        ? q < 0.7
                          ? 'open'
                          : q < 0.8
                            ? 'edge'
                            : 'mid'
                        : q < 0.75
                          ? 'mid'
                          : q < 0.9
                            ? 'stand'
                            : 'open';
      else
        o.cls =
          h < 5.5
            ? 'sap'
            : h < 9.5
              ? q < 0.65
                ? 'young'
                : 'open'
              : q < 0.04
                ? 'hurt'
                : q < 0.09
                  ? 'sparse'
                  : edge
                    ? q < 0.6
                      ? 'open'
                      : q < 0.8
                        ? 'edge'
                        : 'old'
                    : q < 0.55
                      ? 'mid'
                      : q < 0.72
                        ? 'open'
                        : q < 0.88
                          ? 'old'
                          : 'stand';
      if (o.cls === 'hurt' && i) o.species = r4 < 0.7 ? 'fir' : 'spruce';
      //
      o.wide = o.cls === 'under' ? 1 + 0.5 * (wid - 1) : (i ? 1.14 : 1.18) * mix(1, wid, 0.8);
      o.tone = 1.04 + 0.3 * (cw - 0.5) - 0.35 * shade;
      o.warm =
        (i ? 0 : -0.05) + (c.stage !== undefined && !i ? 1.4 * (c.stage - 0.5) + 0.6 * (ch - 0.5) : 1.1 * (ch - 0.5));
      if (!i) o.hue = 0.23 + 0.44 * hue;
      if (!i && O.cast > 0 && t.px > 12 && c.kind !== 'arch' && c.kind !== 'pier') {
        const p = farCast(c, res.eye, O.cast);
        o.warm = clamp(mix(o.warm, -0.05 + 0.75 * p + 0.3 * (ch - 0.5), 0.7 * Math.min(1, O.cast)), -0.9, 0.9) || 0.01;
        o.hue = clamp(o.hue + 0.1 * p, 0.2, 0.7);
      }
      t.o = o;
      if (t.lt < 0.6) o.fill = i ? 0.35 : 0.2;
    }
    trees.push(o);
  }
  //
  //
  const trimmed = trimNear(
    list,
    res.track.filter((v, i, l) => i >= l.length * 0.25),
    O.trim,
  ).filter((t) => t.o);
  for (const t of trimmed) {
    t.o.radius *= t.trim / t.o.height;
    t.o.height = t.trim;
  }
  const dark = firOn ? moreDark(list, res.gviews, O.dark, res.limit, (t) => !!t.nr) : [];
  for (const t of dark) {
    const o = t.o,
      r = ih(o.id, 7, 56),
      h = t.trim ? Math.min(t.dark, t.trim * 1.1) : t.dark;
    for (const k of ['tone', 'ascLift', 'ascSun']) delete o[k];
    Object.assign(o, {
      species: 'spruce',
      height: h,
      radius: crownOut(2, h, 0.4),
      hue: sat(0.5 + 0.4 * (t.r3 - 0.5)),
      s2w: 0.15 + 0.15 * clamp((70 - t.px) / 40, 0, 1),
      asc: 1,
      ascFull: t.lead ? 1 : 0.5,
      ascDim: 0.3,
      ascOcc: 0,
      ascW: 1.3 + 0.2 * r,
      lean: Math.min(o.lean, 0.04),
    });
    if (t.lt < 0.6) o.s2cal = 0.2;
    nL--;
    nC++;
  }
  const glow = list.filter((t) => t.glow);
  for (const t of nears) {
    const o = t.o,
      c = t.c;
    if (t.dark) continue;
    if (t.byTrack ? t.trim || t.r1 < 0.6 : t.px > 40 && t.r1 < 0.35 && c.kind !== 'arch' && c.kind !== 'pier')
      o.ascOdd = 1;
    if (
      O.cast > 0 &&
      c.kind !== 'arch' &&
      c.kind !== 'pier' &&
      !glow.some((g) => (g.x - t.x) ** 2 + (g.z - t.z) ** 2 < 900)
    )
      o.ascCast = ascCast(o.ascLift || 0, o.ascDim || 0, ...treeCast(t, res.eye, o.hue, O.cast));
  }
  const st = {
    ...res.st,
    cut,
    planted: list.length,
    full: nFull,
    closeL: nL,
    alderN: nA,
    gilt: nG,
    closeC: nC,
    snags: nS,
    dark: dark.length,
    trimmed: trimmed.length,
    gold: +(list.filter((t) => t.gold).length / Math.max(1, list.length)).toFixed(2),
    mem: !!memory,
    ms: Math.round(performance.now() - t0),
  };
  ctx.ascentForest = st;
  ctx.shelfForest = before || st;
  return st;
}
