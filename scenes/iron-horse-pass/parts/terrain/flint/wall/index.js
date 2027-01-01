//
//
//
import { makeGrid, wx, wz } from './frame.js';
import { readSite } from './site.js';
import { MASSING, buildMassingFast, anchors } from './massing.js';
import { pickLedges, claimOf, plantInForest } from './trees.js';
import * as surface from './surface.js';
import * as organic from './organic.js';
import { seatMassed, bakePiece, sunVis, occlusion } from './bake.js';
import { buildHero, HERO } from './hero.js';
import { makeShoulder, makeApron, dressEdges, cling } from './edges.js';
import { detailTile, WGSL } from './material.js';
import { fitEvents, carveEvents, clearFan } from './events.js';
import { applyLayout, finish, hold, floorOf, perchTrees } from './layout.js';
import { trainCap } from '../p4/plan.js';
import { closePoints } from '../p4/close.js';
import { fitSeam } from './fit.js';

//
//
export const LOOK4 = {
  crisp: 0.65,
  clarity: 0.6,
  relief: 0.6,
  rake: 0.85,
  crease: 0.45,
  contact: 0.45,
  soft: 0.08,
  bias: 0.1,
  calm: 0.5,
  vary: 0.7,
  sun: 0.95,
  msun: 0.3,
  curve: 0.12,
  pivot: 0.12,
  model: 0.7,
  deep: 0.45,
};
export const CONFIG = { west: MASSING.west, east: MASSING.east, cell: 0.17, step: 2, y0: -102, y1: 9 };

export function generateWall(heightAt, o = {}) {
  const c = { ...CONFIG, ...o },
    t0 = performance.now(),
    ms = {};
  const lap = (k, t) => {
    ms[k] = Math.round(performance.now() - t);
    return performance.now();
  };
  const C0 = c.compose || {};
  const site = readSite(heightAt, Math.min(c.west, MASSING.west) - 20, Math.max(c.east, MASSING.east) + 16);
  const G = makeGrid(c.west, c.east, c.y0, c.y1, c.cell);
  let t = lap('site', t0);
  const F = buildMassingFast(site, G, C0),
    C = (F.C = anchors(F, C0));
  t = lap('form', t);
  const S = seatMassed(F, site, { fadeW: 14, fadeE: 8, ...c });
  fitSeam(c.close || null);
  applyLayout(F, S, site);
  const ev = fitEvents(F.SV);
  carveEvents(F, ev);
  {
    const f = ev.fall,
      near = (u, m) => Math.abs(u - f.u) < m;
    C.scars = C.scars.filter((s) => !near(s[0], 20));
    C.falls = C.falls.filter((s) => s.u > 4 || !near(s.u, 20));
    C.talus = C.talus.filter((s) => !near(s[0], 12));
    C.groves = C.groves.filter((s) => s[0] > 4 || !near(s[0], 14));
    C.broken = C.broken.filter((s) => !near(s[0], 10));
    C.falls.unshift({ u: f.u + 3, y: f.y + f.ht / 2, hw: f.hw, ht: f.ht, age: f.age });
    C.talus.push([f.foot - 4, 10, 7, 12, 1]);
    C.broken.push([f.u + 17, f.y - 8, 4, 16, 0.9], [f.foot - 2, f.y - f.ht * 0.68, 12, 6, 0.8]);
    C.seeps.push([f.u - 17, null, 1.3, 70, 2.4], [f.u + 14, null, 1.25, 65, 2.2]);
  }
  if (!c.surface) {
    organic.reshape(F, S);
    t = lap('organicForm', t);
  }
  const gen = c.surface || organic;
  const shape0 = S.shape;
  S.shape = (A) => {
    hold(G, A, S.jt, S.jb);
    shape0(A);
  };
  const out = gen.generate(F, site, { shape: S.shape, rimVeg: S.rimVeg, bare: S.bare, ...c });
  t = lap('surface', t);
  const src = C.talus || [],
    site4 = { ...site, H: floorOf(site) },
    ap = makeApron(G, out, S, site4, src),
    sh = makeShoulder(G);
  const D1 = out.D.slice(),
    light = { V: sunVis(G, D1, site, null, 1), O: occlusion(G, D1) };
  light.S = light.V.S;
  const hero =
    c.hero !== false && c.east > HERO.u0 + 20 && c.west < HERO.u0
      ? (c.surface ? buildHero : organic.buildHero)(F, { ...out, D: D1 }, S, site, heightAt, light, {
          ...HERO,
          u1: c.east >= MASSING.east ? HERO.u1 : c.east,
        })
      : null;
  if (hero) {
    out.D.set(D1);
  }
  const res = bakePiece(out, site, {
    step: c.step,
    seat: S,
    heightAt,
    name: 'escarpment',
    tol: c.tol ?? 0.16,
    apron: ap,
    shoulder: sh,
    light,
  });
  const pieces = [res.piece];
  let cover = res.cover;
  if (hero) {
    const hr = hero.bake();
    pieces.push(hr.piece);
    ms.hero = hr.piece.idx.length / 3;
  }
  const dr = dressEdges(G, { ...F, D: out.D }, S, res, ap, site4, src);
  pieces.push(...dr.pieces);
  if (hero) {
    const g = cling(hero);
    if (g) pieces.push(g);
  }
  if (out.count) {
    ms.count = { ...out.count, ...dr.cnt, stones: ap.n + sh.n };
    ms.win = out.wc;
  }
  //
  const at = (u, y) => {
    const i = Math.max(0, Math.min(G.w - 1, Math.round((u - G.u0) / G.cell))),
      j = Math.max(0, Math.min(G.h - 1, Math.round((y - G.y0) / G.cell))),
      d = out.D[j * G.w + i];
    return { x: +wx(u, d).toFixed(2), y: +y.toFixed(2), z: +wz(u, d).toFixed(2) };
  };
  const scars = [];
  for (const g of F.GU) {
    const y = F.bot(g.u) + 12,
      u = F.gullyU(g, y);
    if (u > c.west && u < c.east) scars.push({ ...at(u, y), size: +(g.hw * 2.5).toFixed(1), age: 0.8, kind: 'gully' });
  }
  for (const f of out.falls || [])
    if (f.u > c.west && f.u < c.east)
      scars.push({ ...at(f.u, f.y - f.ht / 2), size: +(f.hw * 2).toFixed(1), age: +f.age.toFixed(2), kind: 'fall' });
  let trees = [];
  try {
    trees = pickLedges(out, F, C.groves, res.light);
  } catch (e) {
    console.warn('wall: no ledge trees', e);
  }
  if (cover) {
    cover.claim = claimOf(cover);
    clearFan(cover, ev.fall);
    if (S.bareC) for (let k = 0; k < S.bareC.length; k++) if (S.bareC[k]) cover.claim[k] = 255;
  }
  trees = trees.concat(perchTrees(G, D1)).filter((t) => t.y + t.h < trainCap(t.x, t.z));
  const fin = finish(pieces, cover, heightAt);
  ms.held = fin.held;
  const textures = [detailTile()];
  lap('bake', t);
  ms.trees = trees.length;
  if (out.ms) Object.assign(ms, out.ms, { cells: out.cells, gain: +out.gain.toFixed(2) });
  ms.total = Math.round(performance.now() - t0);
  return { role: 'wall', pieces, cover, trees, scars, wgsl: WGSL, textures, stats: ms, look: LOOK4 };
}

export async function build(env) {
  const p = env.param || ((k, d) => d);
  const close = env.load ? await closePoints(env) : null;
  const r = generateWall(env.heightAt, { close, west: +p('wallwest', CONFIG.west), east: +p('walleast', CONFIG.east) });
  console.log('wall: ' + JSON.stringify(r.stats));
  try {
    if (+p('walltrees', 1) && !env.baking) await plantInForest(r.trees);
  } catch (e) {
    console.warn('wall: ledge trees unavailable', e);
  }
  const { trees, ...set } = r;
  return set;
}
