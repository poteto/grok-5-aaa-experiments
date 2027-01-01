//
//
//
import { MAT, clamp, lerp, rng } from './kit.js';
import { weatherSpan } from './spanwx.js';
import { dressSkin, ownsSkin } from './chasm-bridge-skin.js';
import { skinData } from './chasm-bridge-data.js';
import { dressClose } from './chasm-bridge-wear.js';
import { woodShape, SHAPE_OPTS } from './span-wood-look.js';
import { shapeDress } from './span-wood-shape.js';

export function erasOf(K) {
  const {
    X0,
    X1,
    great: [TW, TE],
  } = K;
  const Z = [
    [X0 - 30, TW.rear, 'brown'],
    [TW.rear, TE.rear, 'main'],
    [TE.rear, X1 + 90, 'brown'],
  ];
  const at = (s) => {
    for (const [a, b, k] of Z) if (s >= a && s < b) return k;
    return 'brown';
  };
  return { Z, at };
}

const MINOR = new Set([
  'brace',
  'sway',
  'girt',
  'sash',
  'strut',
  'knee',
  'strain',
  'counter',
  'web',
  'handrail',
  'railpost',
]);
const MAJOR = new Set(['post', 'batter', 'endpost', 'sill', 'cap']);

//
export const LOOK = {
  silver: { t: 1.35, s: 0.85, y: 0, c: 0 },
  brown: { t: 0.95, s: 0.6, y: 0, c: 0.15 },
  main: { t: 1.0, s: 0.55, y: 0, c: 0.15 },
  dark: { t: 1.0, s: 0.2, y: 0, c: 0.45 },
  fresh: { t: 1.9, s: 0.0, y: 1, c: 0 },
  creo: { t: 0.8, s: 0.15, y: 0, c: 0.85 },
  char: { t: 0.45, s: 0.05, y: 0, c: 1 },
  pale: { t: 1.6, s: 0.5, y: 0.4, c: 0 },
  fascia: { t: 1.8, s: 0.5, y: 0.3, c: 0 },
  worn: { t: 1.4, s: 0.8, y: 0, c: 0 },
  mend: { t: 1.2, s: 0.35, y: 0.3, c: 0 },
};

function eraOf(K, p, s, up, zone, r2) {
  if (p.era) return p.era;
  let e = K.era.at(s);
  const minor = MINOR.has(p.role) || !!p.flat;
  if (zone === 'tower' || p.rib) e = s < K.great[1].rear + 3 ? 'main' : 'brown';
  else if (e === 'main' && zone === 'bent') e = 'brown';
  if (e === 'brown' && minor && r2 < 0.16) e = 'silver';
  else if (e === 'brown' && minor && r2 > 0.9) e = 'dark';
  else if (e === 'main' && !p.rib && (minor || p.role === 'diagonal') && r2 < 0.12) e = 'worn';
  else if (e === 'main' && !p.rib && (minor || p.role === 'diagonal') && r2 > 0.92) e = 'dark';
  //
  if (zone === 'bent' && p.foot >= 1 && MAJOR.has(p.role) && up < -12 && r2 > 0.7) e = 'dark';
  return e;
}

const LIGHT_MINOR = new Set(['sway', 'brace', 'sash', 'strut', 'girt', 'web']);
const YEARS = [1895, 1899, 1902, 1902, 1905, 1907];
const FACE = new Float32Array([0.4, 0.4, 0.4, 0.4]);
/* 
                                                                                                           
                                                                                                     
                        
 */
export function lightWeather(W, E, full) {
  const D = E.K.D;
  if (!skinData() || D.cbSkin === 0 || D.trace || D.wear === 0 || D.sticks === 0) return full(W, E);
  const t0 = performance.now(),
    all = W.parts,
    rest = [],
    held = [];
  for (const p of all) {
    if (
      held.length < 15000 &&
      p.mat === MAT.WOOD &&
      p.role &&
      !p.track &&
      !p.lineside &&
      p.role !== 'proxy' &&
      p.role !== 'dap' &&
      ownsSkin(p)
    )
      held.push(p);
    else rest.push(p);
  }
  W.parts = rest;
  const wx = full(W, E);
  W.parts = all;
  const hist = wx.stats.years;
  for (const p of held) {
    //
    let s = ((Math.floor(p.seed * 16777216) * 31 + 51077) * 2654435761) >>> 0 || 7;
    const H = () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    let year = p.renew || (H() < (LIGHT_MINOR.has(p.role) ? 0.55 : 0.3) ? YEARS[Math.floor(H() * 6)] : 1888);
    year = p.camp === 2 ? 1907 : p.camp === 1 ? 1902 : year > 1904 && H() < 0.6 ? 1902 : year;
    H();
    H();
    H();
    const wj = (H() * 2 - 1) * 0.15,
      wp = 0.4 + 0.8 * H(),
      yrs = 1908 - year + 0.4;
    hist[year] = (hist[year] || 0) + 1;
    if (p.role === 'sill' && year >= 1905) p.creo = 0.6;
    p.age = 1 - Math.exp(-yrs / 5);
    p.wear = clamp(0.2 + yrs / 22 + wj);
    p.warp = clamp(yrs / 15) * wp;
    p.splash = -1;
    p.shade = 1;
    p.face = FACE;
    p.env = null;
  }
  for (const p of rest) {
    const o = p.of;
    if (o && o.face === FACE) {
      p.age = o.age;
      p.wear = o.wear;
      p.seed = o.seed;
      if (o.creo !== undefined) p.creo = o.creo;
      p.shade = 1;
      p.splash = -1;
      p.warp = 0;
      p.face = FACE;
      if (o.still) p.still = 1;
    }
    if (p.host) p.age = p.host.age;
  }
  wx.stats.members += held.length;
  wx.stats.ms = Math.round(performance.now() - t0);
  return wx;
}

export function eraWeather(W, E, wx) {
  const K = E.K,
    D = K.D,
    look = { ...LOOK, ...(D.look || {}) };
  const count = {};
  const t0 = performance.now();
  //
  for (const p of wx.mem || W.parts) {
    if (p.role !== 'decktie' || !K.clearEdge(p.s)) continue;
    const Q = rng(Math.floor(p.seed * 1e7) + 57),
      r = Q();
    if (r < 0.14) {
      p.creo = 1;
      p.age = Q.r(0.1, 0.4);
      p.soot *= 0.6;
    } else if (r < 0.6) {
      p.creo = Q.r(0, 0.3);
      p.age = Q.r(0.6, 1);
      p.soot *= Q.r(0.2, 0.6);
    } else {
      p.creo = Q.r(0.4, 0.9);
      p.age = Q.r(0.5, 1);
      p.soot *= Q.r(0.5, 0.9);
    }
  }
  if (skinData() && D.cbSkin !== 0) {
    //
    dressSkin(W, K, wx, (p, s, up, zone, r2) => {
      const e = eraOf(K, p, s, up, zone, r2);
      count[e] = (count[e] || 0) + 1;
      return e;
    });
  } else {
    K.wxHook = () => {
      for (const p of wx.mem || []) {
        if (!p.wx) continue;
        const { s, up, shade, zone } = p.wx;
        const Q = rng(Math.floor(p.seed * 1e7) + 91),
          r = Q(),
          r2 = Q(),
          r3 = Q();
        const e = eraOf(K, p, s, up, zone, r2);
        count[e] = (count[e] || 0) + 1;
        const L = look[e] || look.brown;
        const lift = lerp(1, D.wxShade, shade);
        const base = p.shade / lift;
        const spread = Math.pow(clamp(base / D.wxTone, 0.4, 2.2), p.rib ? 0.3 : e === 'fresh' ? 0.4 : 0.75);
        let t = L.t * spread;
        if (p.lam) t = L.t * (p.gain || 1);
        if (p.rib) t *= D.ribTone ?? 1.12;
        if (zone === 'truss' && !p.rib && e === 'main') t *= 0.93;
        const sv = L.s + (p.patina - D.wxSilver) * (e === 'fresh' || e === 'creo' || p.rib ? 0.2 : 0.5);
        p.shade = clamp(t * lift, 0.25, 3.8);
        p.patina = clamp(sv, 0.02, 1);
        p.young = L.y * (0.85 + 0.15 * r3);
        p.creo = L.c ? L.c * (0.85 + 0.15 * r) : 0;
        if (e === 'main' || e === 'dark') {
          p.soot = (p.soot || 0) * 0.4;
          p.wx.damp *= 0.5;
        }
        if (e === 'char') {
          p.soot = 1;
          p.wear = 1;
        }
        if (e === 'fresh') {
          p.soot *= 0.2;
          p.wear = 0.2;
          p.wx.damp *= 0.3;
        }
        p.eraK = e;
      }
    };
    weatherSpan(W, E, wx);
  }
  wx.stats.wear = { ...K.wearStats, sticks: dressClose(W, K) || 0 };
  if (skinData() && D.cbSkin !== 0) {
    shapeDress(W, K, SHAPE_OPTS);
    woodShape(W, K);
  }
  wx.stats.eras = count;
  wx.stats.eraMs = Math.round(performance.now() - t0);
  return wx;
}
