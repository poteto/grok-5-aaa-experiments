//
//
//
//
//
import * as L from '../../layout.js';
import { MAT, SHAPE, dot, nrm, clamp, lerp, sstep, rng, hash1 as shash } from './kit.js';
import { skinGreat } from './spanskin.js';
import { woodSite, woodRows, putWood } from './span-wood-api.js';
import * as LOOK from './span-wood-look.js';
import { orderOf, familyOf, chainPlies, forged, boltedPlates } from './span-skin.js';
import {
  AW,
  S0,
  SW,
  SH,
  SPER,
  SMAX,
  EW,
  EH,
  NS,
  ND,
  S_0,
  fieldAt,
  skinData,
  jointKey,
  jointZone,
  SEG,
  HLAYER,
  SHN,
} from './chasm-bridge-data.js';

//
//
export const TINT = {
  main: { c: [0.141, 0.107, 0.091], g: [0.15, 0.148, 0.158], s: 0.54, a: 1, b: 0, v: 1 },
  brown: { c: [0.138, 0.106, 0.091], g: [0.148, 0.146, 0.156], s: 0.56, a: 1, b: 0, v: 1 },
  silver: { c: [0.125, 0.102, 0.093], g: [0.164, 0.162, 0.172], s: 0.78, a: 1, b: 2, v: 0.8 },
  fresh: { c: [0.138, 0.106, 0.091], g: [0.146, 0.144, 0.156], s: 0.56, a: 1, b: 0, v: 1 },
  dark: { c: [0.08, 0.062, 0.055], g: [0.1, 0.098, 0.106], s: 0.34, a: 0.9, b: 0, v: 0.6 },
  creo: { c: [0.059, 0.051, 0.047], g: [0.082, 0.079, 0.084], s: 0.35, a: 0.85, b: 0, v: 0.4 },
  char: { c: [0.024, 0.022, 0.022], g: [0.05, 0.049, 0.053], s: 0.3, a: 1, b: 2, v: 0.2 },
  //
  mend: { c: [0.169, 0.136, 0.117], g: [0.172, 0.158, 0.156], s: 0.34, a: 0.7, b: 0, v: 0.5 },
  fascia: { c: [0.124, 0.107, 0.1], g: [0.137, 0.135, 0.147], s: 0.6, a: 0.8, b: 0, v: 0 },
  //
  worn: { c: [0.125, 0.102, 0.093], g: [0.172, 0.172, 0.188], s: 0.8, a: 1, b: 2, v: 0.7 },
  pale: { c: [0.151, 0.123, 0.109], g: [0.17, 0.168, 0.18], s: 0.65, a: 0.85, b: 0, v: 0.4 },
};

const LAP = new Set(['brace', 'sway', 'girt', 'sash']);
const RUN = new Set(['stringer', 'chord', 'tie', 'jack']);
const CHORDY = new Set(['chord', 'tie', 'stringer']);
const CLS = { decktie: 3, plank: 4, guard: 5, dap: 5, handrail: 6, railpost: 6, floor: 7 };
const hash1 = (i) => shash(i) + 0.5; //
//
const NT = new Float32Array(4096);
for (let i = 0; i < 4096; i++) NT[i] = hash1(i * 7 + 13);
const noise1 = (x) => {
  const i = Math.floor(x),
    t = x - i,
    u = t * t * (3 - 2 * t),
    a = NT[i & 4095];
  return a + (NT[(i + 1) & 4095] - a) * u;
};
const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ss = (a, b, x) => {
  let t = (x - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};
const jw = (x, hw, bolt, con, kind, off = 0) =>
  (clamp(Math.round(x * 100), 0, 4095) |
    (clamp(Math.round(hw * 25), 1, 31) << 12) |
    (bolt << 17) |
    (con << 21) |
    (kind << 25) |
    (clamp(Math.round(off * 7.5 + 8), 0, 15) << 28)) >>>
  0;
const a0 = (b, p) => (b + p.skin) * 32;
const isLap = (q) => q.flat || (LAP.has(q.role) && q.hy < q.hz * 0.7);
const skinnable = (p) => p.mat === MAT.WOOD && p.splash < 0 && (p.shape === SHAPE.BOX || p.shape === SHAPE.TIE);
export const ownsSkin = (p) =>
  !p.of && p.role !== 'decktie' && p.role !== 'floor' && (p.shape === SHAPE.BOX || p.shape === SHAPE.TIE);

export function dressSkin(W, K, wx, eraOf) {
  const data = skinData();
  const t0 = performance.now(),
    D = Object.assign(K.D, LOOK.OPTS || {}),
    tint = { ...TINT, ...(D.tint || {}) };
  const sun = nrm(L.SUN_DIR);
  //
  const sA = Math.floor(K.X0 - 40),
    sN = Math.ceil(K.X1 + 120) - sA;
  const ST = new Array(sN);
  const bents = K.allB;
  const station = (s) => {
    let k = Math.round(s) - sA;
    k = k < 0 ? 0 : k >= sN ? sN - 1 : k;
    let q = ST[k];
    if (!q) {
      const m = k + sA;
      let i = 0;
      while (i < bents.length - 2 && bents[i + 1].s < m) i++;
      const a = bents[i],
        b = bents[i + 1];
      ST[k] = q = {
        k: m,
        o: K.C(m, 0, 0),
        R: K.R_(m),
        H: K.H_(m),
        g: K.Y(m + 1) - K.Y(m),
        foot: lerp(a.foot ?? a.base, b.foot ?? b.base, clamp((m - a.s) / Math.max(0.1, b.s - a.s))),
      };
    }
    return q;
  };
  //
  const mine = [],
    rest = [];
  const TL = D.towerLen ?? 5.6;
  const own = (p) => p.shade && p.role !== 'decktie' && p.role !== 'floor' && skinnable(p);
  //
  const gangs = [];
  {
    const G = rng(808);
    for (let i = 0; i < 6; i++) {
      const s = lerp(K.X0 + 12, K.X1 - 15, (i + G()) / 6);
      gangs.push([s, -6 - G() * 26, 4 + G() * 4]);
    }
  }
  for (const p of W.parts) {
    if (p.of || !own(p) || mine.length >= SMAX) continue;
    const q = station(p.s),
      dx = p.c[0] - q.o[0],
      dy = p.c[1] - q.o[1],
      dz = p.c[2] - q.o[2];
    const ds = dx * q.H[0] + dz * q.H[2],
      s = q.k + ds,
      l = dx * q.R[0] + dz * q.R[2],
      up = dy - ds * q.g;
    const env = p.wxEnv;
    const zone =
      p.zone || (s > K.T0 && s < K.T1 ? 'truss' : s > K.T0 - TL - 0.5 && s < K.T1 + TL + 0.5 ? 'tower' : 'bent');
    p.zone = zone;
    const hw = env?.hw && env !== K.envBent ? env.hw(up) : zone === 'truss' ? K.span.TG : K.ubAt(s, up);
    const above = zone === 'truss' ? 20 : Math.max(0, up - q.foot);
    const r2 = hash1(Math.floor(p.seed * 1e7) + 91);
    if ((!p.era || p.era === 'silver') && p.sec && l > 0.5 && !p.inner && zone !== 'truss') {
      for (let g = 0; g < gangs.length; g++) {
        const G = gangs[g],
          d = Math.hypot(s - G[0], (up - G[1]) * 1.3);
        if (d < G[2] * 1.5 && r2 < 0.75 * (1 - d / (G[2] * 1.5)) + 0.15) {
          p.era = 'mend';
          break;
        }
      }
    }
    p.eraK = eraOf(p, s, up, zone, r2);
    p.wx = { hw, above, shade: K.shadeAt(s, up), zone, s, l, up, damp: 0 };
    p.cheap = 1;
    p.renew = 0;
    p.fresh = 0;
    if (p.low) p.wear = Math.max(p.wear || 0, 0.75 + 0.25 * r2);
    if (p.eraK === 'char') p.wear = 1;
    else if (p.eraK === 'fresh') p.wear = 0.25;
    p.cb = 1;
    mine.push(p);
  }
  for (const p of W.parts) {
    if (p.cb) continue;
    if (p.of?.cb && !p.deckPitch && skinnable(p) && mine.length < SMAX) {
      p.wx = p.of.wx;
      p.cheap = 1;
      p.cb = 1;
      mine.push(p);
      continue;
    }
    rest.push(p);
  }
  //
  const all = W.parts;
  W.parts = rest;
  skinGreat(W, K);
  W.parts = all;
  for (const p of all) if (p.wxEnv !== undefined) p.wxEnv = null;
  const old = W.skin;
  const n = mine.length;
  const hasCast = true,
    castK = D.castK ?? 1;
  const base = wx.h,
    strips = S0 + Math.ceil(n / SPER) * SH,
    cast0 = strips,
    wood0 = strips + Math.ceil(n / SPER),
    rel0 = wood0 + woodRows(n),
    extra0 = rel0 + (data.relief ? 2 * HLAYER : 0);
  const site = woodSite(K),
    wctx = { W, K, D, data, site, members: mine, rest, sun, station, extra0, rel0, cast0, wood0 };
  wctx.st = LOOK.woodBegin(wctx) || {};
  const rows = extra0 + (wctx.st.extraRows || 0);
  const atlas = new Uint8Array(AW * (base + rows) * 4);
  atlas.set(wx.atlas.subarray(0, AW * base * 4));
  const A = atlas.subarray(AW * base * 4);
  A.set(data.atlas, 0);
  wctx.A = A;
  if (data.relief) A.set(data.relief, rel0 * AW * 4);
  chainPlies(mine);
  const buf = new ArrayBuffer(n * 128),
    F = new Float32Array(buf),
    U = new Uint32Array(buf),
    X = new Float32Array(n * 2),
    XO = new Uint32Array(n * 2);
  const f4 = [0, 0, 0, 0],
    field = data.field;
  const gainAll = D.cbGain ?? 1.0,
    vary = D.cbVary ?? 1;
  const kPri = D.ordPri ?? 1.08,
    kSec = D.ordSec ?? 0.9,
    kRib = D.ordRib ?? 1.1,
    famK = D.famK ?? 1,
    simK = D.simK ?? 1;
  let simHits = 0;
  const WM = data.weather;
  const wIdx = (s, d) => {
    let i = ((s - S_0) * (EW / NS)) | 0,
      j = (d * (EH / ND)) | 0;
    i = i < 0 ? 0 : i >= EW ? EW - 1 : i;
    j = j < 0 ? 0 : j >= EH ? EH - 1 : j;
    return (j * EW + i) * 4;
  };
  //
  const tEnc = new Float32Array(SW),
    tSun = new Float32Array(SW),
    tSky = new Float32Array(SW),
    tWat = new Float32Array(SW),
    tCon = new Float32Array(SW),
    tWet = new Float32Array(SW);
  let hits = 0,
    miss = 0;
  for (let i = 0; i < n; i++) {
    const p = mine[i],
      src = p.of || p,
      w = p.wx,
      era = src.eraK,
      T = tint[era] || tint.brown;
    const V = (T.v || 0) * vary,
      line = era === 'fascia',
      role = src.role,
      rib = !!src.rib,
      face1 = !!src.face1;
    const q = station(p.s),
      R = q.R,
      H = q.H,
      ax = p.ax,
      ay = p.ay,
      az = p.az,
      Ln = p.L;
    const dx = p.o[0] - q.o[0],
      dy = p.o[1] - q.o[1],
      dz = p.o[2] - q.o[2];
    const d0 = dx * H[0] + dz * H[2],
      s0 = q.k + d0,
      lat0 = dx * R[0] + dz * R[2],
      u0 = dy - d0 * q.g;
    const depth0 = -u0,
      dlat = ax[0] * R[0] + ax[2] * R[2],
      ds = ax[0] * H[0] + ax[2] * H[2];
    const hwF = Math.max(1, w.hw),
      dc = w.up - u0;
    const cls = CLS[role] ?? (isLap(p) || isLap(src) ? 1 : RUN.has(role) ? 2 : 0);
    const lam = !!src.lam,
      lamAt = src.lamAt ?? src.lam,
      kind = lam ? 3 : cls >= 4 ? 4 : cls;
    const inner = src.inner ? 1 : 0,
      foot = src.foot || 0,
      shade = w.shade;
    const zone = w.zone === 'truss' ? 2 : w.zone === 'tower' ? 1 : 0;
    const expo =
      zone === 1 ? (w.s < K.T0 + 1.5 && w.s > K.T0 - 1.8 ? 1 : w.s > K.T1 - 1.5 && w.s < K.T1 + 1.8 ? -1 : 0) : 0;
    const low = p.s > K.cv.s0 && p.s < K.cv.s1 && u0 > -22;
    const ply = p.ply || (low && role === 'stringer' && p === src && p.hy > 0.24 ? [2, 1] : null);
    const gap = p.gap || (low && role === 'stringer' ? 0.022 : 0.05);
    const seed = Math.floor(p.seed * 1e7);
    const r1 = hash1(seed + 404),
      r2 = hash1(seed + 405),
      r3 = hash1(seed + 406),
      r4 = hash1(seed + 407);
    const z = (hash1(seed + 408) + hash1(seed + 409) + hash1(seed + 410) - 1.5) * 2;
    //
    const arc = src.arc,
      chord = rib && lam;
    const stand = Math.abs(ax[1]),
      down1 = ax[1] > 0 ? -1 : 1; //
    const east2 = w.s > K.T1 ? 0.75 : 1; //
    const ord = orderOf(src),
      o2 = ord / 2;
    const R_ = simK > 0 && !line && kind !== 4 ? data.sim?.get(jointKey(src)) : null;
    if (R_) simHits++;
    //
    const own_ = low && !lam && !rib && w.s > K.T0 - 30 && w.s < K.T1 && w.up > -16;
    const free = own_ && w.up > -9 ? 1 : 0;
    const spread = (line ? 0.02 : chord ? 0.07 : lam ? 0.1 : free ? 0.2 : lerp(0.2, 0.1, o2)) * (rib ? 1 : east2);
    //
    const jit = (r4 - 0.5) * 5;
    const lotI = Math.floor((w.s + jit) / 8) * 131 + Math.floor((-w.up + jit * 0.6) / 11.4) * 17;
    const lot = (hash1(lotI + 5000) - 0.5) * (lam || line || rib ? 0.05 : 0.12),
      lotS = (hash1(lotI + 9000) - 0.5) * (lam || line || rib ? 0.08 : 0.18);
    let k = Math.exp(spread * z + lot * (1 - 0.6 * o2)) * gainAll;
    const fam =
      line || era === 'char' || era === 'creo'
        ? [1, 0, 0, 0]
        : familyOf(hash1(Math.floor(src.seed * 1e7) + 413), hash1(lotI + 7000), lam ? 3 : ord, free);
    k *= lerp(1, fam[0], famK);
    //
    const camp =
      rib || line || lam ? 0 : clamp((noise1(w.s / 17 + 311) + noise1(-w.up / 12 + w.s / 40 + 977) - 1) * 1.8, -1, 1);
    k *= 1 + (D.campK ?? 0.07) * camp * (1 - 0.6 * o2);
    if (rib) k *= 1 + 0.2 * (noise1(w.s * 0.09 + 40) - 0.5);
    const east = sstep(K.T1 + 30, K.T1 + 60, w.s);
    k *= 1 + (D.eastK ?? 0.06) * east;
    //
    k *= 1 + (D.shadeK ?? 0.15) * shade;
    if (src.gain)
      k *=
        src.gain > 0.8 || line
          ? ord >= 2 && !rib && !line && !free && src.gain > 1
            ? 1 + (src.gain - 1) * 0.4
            : src.gain
          : rib
            ? 0.85
            : lerp(src.gain, 0.66 + (src.gain - 0.8) * 0.5, ss(0.8, 0.74, src.gain)); //
    //
    //
    const longR = ord >= 2 && !rib && !free && !CHORDY.has(role) && stand > 0.25 && stand < 0.9 ? 1 : 0;
    const kp = longR ? lerp(kSec, kPri, D.rakeK ?? 0.85) : kPri;
    if (!line && kind !== 4)
      k *= ord >= 1 ? lerp(lerp(kSec, kPri, 0.45), kp, ord - 1) : lerp(kSec, lerp(kSec, kPri, 0.45), ord);
    if (role === 'sill' || role === 'cap')
      k *= role === 'sill' && w.up < -16 ? 0.8 : 0.88; //
    else if (role === 'sway') k *= 0.9;
    if (role === 'counter' || role === 'lateral' || role === 'swayframe') k *= 0.86;
    //
    if (rib) k *= ord >= 2 ? (face1 || (!inner && (src.gain || 1) > 1) ? kRib : 1) : 0.95;
    else if (zone === 2 && (era === 'main' || era === 'worn')) k *= src.span1 ? (D.spanK ?? 0.98) : 1.0;
    const hue = (r2 - 0.5) * (line ? 0.02 : lam ? 0.06 : 0.14) + 0.04 * shade + fam[2] * 0.3 * famK - (D.coolK ?? 0),
      red = fam[3] * 0.06 * famK;
    let silv = line
      ? T.s
      : T.s +
        ((r3 - 0.5) * (chord ? 0.2 : free ? 0.5 : lerp(0.4, 0.2, o2)) +
          lotS * (1 - 0.6 * o2) +
          0.08 * camp +
          fam[1] * famK +
          (chord ? 0.0 : longR ? 0.0 : lerp(0.02, -0.02, o2))) *
          T.a +
        (src.sv || 0);
    const lift1 = free && !src.span1;
    if (own_ && !line) {
      silv += 0.08 * T.a;
      k *= (lift1 ? (D.ownK ?? 1.12) : 1.12) + (r1 - 0.5) * 0.3;
    }
    if (!line) silv -= 0.12 * shade; //
    if (arc) silv += (0.5 - arc[2]) * 0.22; //
    //
    let damp = 0,
      soot = 0,
      runK = 0;
    if (!line) {
      const wi = wIdx(w.s, -w.up);
      //
      const colH = hash1(Math.round(w.s / 1.5) * 37 + (w.l > 0 ? 11 : 977));
      const own2 = stand > 0.8 ? 0.65 * colH + 0.35 * r4 : r4;
      const bz = (ss(0.15, 0.85, WM[wi + 1] / 255) - 0.5) * 2 * V * (rib ? 0.6 : own_ ? 0.5 : zone === 1 ? 0.6 : 1);
      silv += bz * 0.2 * (0.5 + 0.5 * T.a);
      k *= 1 + (D.bzK ?? 0.1) * bz * (bz > 0 ? 0.7 : 1) * (1 - 0.4 * o2);
      if (kind !== 4) {
        const level = stand < 0.3 ? 1 : 0;
        //
        const take = (level ? 1.15 : stand > 0.8 ? 0.95 + 0.3 * foot : 0.85) * (0.45 + 1.1 * own2);
        damp = sat((WM[wi + 2] / 255) * take * (0.55 + 0.45 * V) * 1.15 - 0.06);
        soot = sat((WM[wi + 3] / 255) * (0.5 + 1.0 * hash1(seed + 412)) * (0.5 + 0.5 * V) * (own_ ? 0.7 : 1));
        runK = (0.6 + 0.7 * r1) * (0.5 + 0.5 * V);
        if (R_) {
          damp = lerp(damp, sat((R_[17] / 255) * take), 0.5 * simK);
          soot = lerp(soot, sat((R_[16] / 255) * 1.3), 0.5 * simK);
          runK *= lerp(1, 0.6 + (0.9 * R_[21 + 2 * SEG]) / 255, simK);
        }
        if (rib) {
          damp *= chord ? 0.7 : 0.75;
          soot *= 0.6;
          runK *= chord ? 0.65 : 0.85;
        }
        k *= 1 - 0.3 * damp;
        silv -= 0.2 * damp;
      } else soot = (0.3 * WM[wi + 3]) / 255;
    }
    //
    const a = i * 32;
    let J = null;
    if (!lam && !line && cls < 3) {
      if (p === src && jointZone(K, w.s, w.up)) {
        J = data.joints.get(jointKey(p));
        if (J) hits++;
        else if (!inner && Ln > 1.2) {
          miss++;
          //
          const ny = ay[0] * R[0] + ay[2] * R[2],
            nz = az[0] * R[0] + az[2] * R[2],
            sg = w.l < 0 ? -1 : 1;
          const fo = Math.abs(ny) > Math.abs(nz) ? (ny * sg > 0 ? 0 : 2) : nz * sg > 0 ? 1 : 3,
            m = 1 << fo;
          if (cls === 2) {
            J = [];
            for (let x = 0.7; x < Ln - 0.6 && J.length < 8; x += 1.4)
              J.push(jw(x, 0.14, m, 0, 7, J.length & 1 ? 0.3 : -0.3));
          } else J = [jw(0.35, 0.14, m, 0, 7), jw(Ln - 0.35, 0.14, m, 0, 7)];
        }
      }
    }
    //
    const framed = kind !== 4 && !line;
    const mx = (i % SPER) * SW,
      my = S0 + Math.floor(i / SPER) * SH;
    const wk = 0.6 + 0.8 * r1,
      step = Ln / SW;
    //
    const nS = Ln > 6 ? 4 : 2;
    for (let t = 0; t < nS; t++) {
      const x = ((t + 0.5) / nS) * Ln,
        d = depth0 - ax[1] * x,
        lat = lat0 + dlat * x;
      fieldAt(field, s0 + ds * x, d, lat + (lat >= 0 ? 0.6 : -0.6), f4);
      tSky[t] = f4[0];
      tSun[t] = f4[1];
      tWat[t] = f4[2];
    }
    const sd9 = p.seed * 900;
    for (let t = 0; t < SW; t++) {
      const x = (t + 0.5) * step;
      let con = 0,
        wet = 0;
      if (line) {
        const sx = s0 + ds * x;
        tCon[t] = 0.5 + 0.3 * noise1(sx * 0.25 + 3);
        tWet[t] = 0.35 * ss(0.5, 0.9, noise1(sx * 0.4 + 11));
        continue;
      }
      const nz = noise1(x * 0.9 + sd9);
      if (!lam) {
        const e = Math.min(x, Ln - x);
        con = (1 - ss(0, 0.6, e)) * (cls === 1 ? 0.4 : 0.7);
        if (stand > 0.5) {
          const fromTop = down1 < 0 ? Ln - x : x,
            fromBot = Ln - fromTop;
          wet +=
            (1 - ss(0, 0.8 + 2.2 * r2, fromTop)) * 0.65 * wk +
            (1 - ss(0, 0.5 + 1.2 * foot + 2 * damp, fromBot)) * (0.3 + 0.5 * foot + 0.3 * damp);
        }
        if (J)
          for (let j = 0; j < J.length; j++) {
            const v = J[j];
            if (!((v >> 21) & 15)) continue;
            const jx = (v & 4095) / 100,
              jh = ((v >> 12) & 31) * 0.04,
              ddx = x - jx,
              ad = Math.abs(ddx);
            if (ad > 3) continue;
            const c2 = (1 - ss(jh, jh + 0.3, ad)) * (((v >> 25) & 7) === 2 ? 0.4 : 0.8);
            if (c2 > con) con = c2;
            const below = ddx * down1 - jh;
            const w2 =
              below > -0.2 && stand > 0.3
                ? (1 - ss(0, 0.8 + 1.6 * nz, below)) * 0.7 * wk
                : (1 - ss(jh, jh + 0.5, ad)) * 0.35 * wk;
            if (w2 > wet) wet = w2;
          }
        wet += (nz - 0.55) * 0.7 + (own_ ? 0.1 : 0.02) + damp * 0.15;
      } else {
        const sx = s0 + ds * x;
        wet += (noise1((src.lam + x) * 0.45 + p.seed * 300) - 0.5) * 0.6 + (noise1(sx * 0.15 + 7) - 0.5) * 0.5;
        if (arc) {
          //
          const g = arc[0] + (x * (arc[1] / 3)) / Ln,
            j = Math.round(g / arc[1]),
            dj = g - j * arc[1];
          const downhill = (ax[1] < 0 ? 1 : -1) * dj,
            hj = hash1(j * 31 + arc[3] * 7 + 77);
          con = (1 - ss(0.2, 0.6, Math.abs(dj))) * 0.5;
          const w2 = (1 - ss(0.1, 0.6 + 1.6 * hj, downhill)) * (downhill > -0.4 ? 1 : 0) * (0.3 + 0.45 * hj);
          if (w2 > wet) wet = w2;
          wet += (arc[2] - 0.4) * 0.3;
          if (src.lam + x < 0.8) wet += 0.25 * (1 - (src.lam + x) / 0.8);
        }
      }
      tCon[t] = con;
      tWet[t] = wet;
    }
    const nl0 = ay[0] * R[0] + ay[2] * R[2],
      nl1 = az[0] * R[0] + az[2] * R[2];
    const nh0 = ay[0] * H[0] + ay[2] * H[2],
      nh1 = az[0] * H[0] + az[2] * H[2];
    const ns0 = dot(ay, sun),
      ns1 = dot(az, sun);
    //
    const every = Ln < 5 && Math.abs(dlat) * Ln < 1 ? 4 : Ln < 5 ? 2 : 1;
    for (let f = 0; f < 4; f++) {
      const sg = f < 2 ? 1 : -1,
        nl = (f & 1 ? nl1 : nl0) * sg,
        nh = (f & 1 ? nh1 : nh0) * sg,
        ns = (f & 1 ? ns1 : ns0) * sg,
        ny = (f & 1 ? az[1] : ay[1]) * sg;
      const openEnd = expo ? sat(nh * expo * 1.5 + 0.4) : 0;
      let o = ((my + f) * AW + mx) * 4;
      if (line) {
        for (let t = 0; t < SW; t++, o += 4) {
          A[o] = 255;
          A[o + 1] = 255 * tCon[t];
          A[o + 2] = 255 * tWet[t];
          A[o + 3] = 0;
        }
        continue;
      }
      //
      const dose0 = sat(0.42 + 0.35 * ns + 0.15 * nl + 0.4 * ny) * (1 - 0.3 * shade);
      const off = lam ? lamAt + p.seed * 700 + f * 5 : p.seed * 500 + f * 7;
      const fS = R_ ? R_[f * 4] / 255 : 0,
        fM = R_ ? R_[f * 4 + 1] / 255 : 0,
        fK = R_ ? R_[f * 4 + 2] / 255 : 0;
      let enc = 0,
        sky = 0,
        sn = 0,
        wat = 0,
        flow = 0;
      for (let t = 0; t < SW; t++, o += 4) {
        const x = (t + 0.5) * step;
        if (t % every === 0) {
          const xc = x + (every - 1) * 0.5 * step;
          let u = (xc / Ln) * nS - 0.5;
          u = u < 0 ? 0 : u > nS - 1.001 ? nS - 1.001 : u;
          const ui = u | 0,
            uf = u - ui;
          sky = tSky[ui] + (tSky[ui + 1] - tSky[ui]) * uf;
          sn = tSun[ui] + (tSun[ui + 1] - tSun[ui]) * uf;
          wat = tWat[ui] + (tWat[ui + 1] - tWat[ui]) * uf;
          enc = 0;
          if (framed) {
            const d = depth0 - ax[1] * xc,
              lat = lat0 + dlat * xc;
            const under = ss(0.8, 2, d),
              inset = hwF - Math.abs(lat),
              outw = nl * (lat < 0 ? -1 : 1);
            enc = ss(-0.05, 1.1, inset) * under;
            if (inner) enc = Math.max(enc, 0.75 * ss(-0.6, 0.6, inset) * under);
            enc *= 1 - 0.8 * sat(outw) * (1 - ss(0.2, 1.2, inset));
            enc = Math.max(enc, sat(-outw) * 0.6 * under * (1 - ss(0.5, 2, inset)));
            enc *= 1 - 0.85 * openEnd;
            enc *= 1 - 0.15 * ss(10, 35, d);
            //
            enc = sat(enc * 0.9 + (1 - ss(0.3, 0.75, sky)) * 0.4 * under * (1 - 0.6 * sat(outw)));
            if (face1) enc *= 1 - 0.7 * sat(outw);
            //
            if (R_) enc = sat(enc + simK * 0.3 * (1 - ss(0.1, 0.6, fK)) * under * (face1 ? 0.4 : 1));
          }
          if (R_) flow = R_[20 + Math.min(SEG - 1, ((xc / Ln) * SEG) | 0)] / 255;
        }
        const slow = noise1(x * 0.45 + off);
        let dose = dose0 * (1 - 0.6 * enc) * (0.75 + 0.35 * sn) + (slow - 0.5) * (chord ? 0.2 : 0.35);
        let wet = tWet[t] + wat * (chord ? 0.36 : 0.48) * wk;
        if (R_) {
          //
          dose = lerp(dose, 0.12 + 0.8 * fS + (slow - 0.5) * (chord ? 0.15 : 0.3), 0.7 * simK);
          wet = lerp(wet, tWet[t] * 0.8 + (fM * 0.45 + flow * 0.25) * (chord ? 0.7 : 1) * wk, 0.7 * simK);
        }
        A[o] = 255 * sat(1 - enc);
        A[o + 1] = 255 * sat(dose);
        A[o + 2] = 255 * sat(wet);
        A[o + 3] = 255 * sat(tCon[t]);
      }
    }
    if (hasCast) {
      const C_ = framed && p === src ? data.cast.get(jointKey(p)) : null;
      let o = ((cast0 + Math.floor(i / SPER)) * AW + mx) * 4;
      //
      const take = castK * (chord ? 0.25 : longR ? 0.45 : lerp(1, 0.55, o2));
      for (let t = 0; t < SW; t++, o += 4) {
        A[o] = C_ ? 255 * sat((C_[t] / 255) * take) : 0;
        A[o + 1] = C_ ? 255 * sat((C_[SHN + t] / 255) * castK * (chord ? 0.4 : 1)) : 0;
        A[o + 2] = 0;
        A[o + 3] = 255;
      }
    }
    const latC = lat0 + (dlat * Ln) / 2,
      dC = depth0 - (ax[1] * Ln) / 2;
    const back = framed ? (1 - ss(-0.6 * hwF, 0.2 * hwF, latC)) * ss(0.8, 2, dC) * (expo ? 0.3 : 1) : 0;
    const opn = (src.open || 0) | (R_ && p === src ? R_[20 + 2 * SEG] : 0);
    const o0 = lam ? 0 : opn & 1,
      o1 = lam ? 0 : (opn >> 1) & 1;
    let nj = 0;
    if (J) for (; nj < J.length && nj < 8; nj++) U[a + 16 + nj] = J[nj];
    const flags =
      o0 |
      (o1 << 1) |
      (src.butt ? 4 : 0) |
      (nj ? 8 : 0) |
      (arc ? 16 : 0) |
      (line ? 32 : 0) |
      (rib ? 64 : 0) |
      (longR ? 128 : 0) |
      (hasCast ? Math.ceil(n / SPER) << 8 : 0);
    const bg = !T.b && own_ && silv > 0.6 && r4 < 0.6 ? 2 : T.b;
    XO[i * 2] = (Math.round(o2 * 255) | ((data.relief ? base + rel0 : 0) << 8) | ((R_ ? 1 : 0) << 24)) >>> 0;
    if (R_) XO[i * 2 + 1] = (R_[3] | (R_[7] << 8) | (R_[11] << 16) | (R_[15] << 24)) >>> 0;
    const cnt = bg ? 16 : 32,
      board = bg * 16 + Math.floor(hash1(seed + 411) * cnt);
    if (arc) U[a + 16] = ((Math.round(arc[0] * 100) & 0xffff) | (Math.round(arc[2] * 255) << 16)) >>> 0;
    //
    const kMax = gainAll * (rib ? 1.75 : lift1 ? 2.0 : free ? 1.6 : 1.4);
    if (k > kMax) k = kMax + (k - kMax) * 0.3;
    if (longR && !free) {
      if (k > gainAll * 1.3) k = gainAll * 1.3 + (k - gainAll * 1.3) * 0.3;
      silv = Math.min(silv, 0.7);
    }
    const gk = lerp(1, k, 0.9) * (k > 1.15 && !rib && !lift1 ? (1.15 / k) * (1 + (k - 1.15) * 0.4) : 1);
    const wr = {
      core: [T.c[0] * k * (1 + hue * 0.45), T.c[1] * k * (1 + hue * 0.05 - red), T.c[2] * k * (1 - hue * 0.8)],
      grey: [T.g[0] * gk * (1 + hue * 0.2), T.g[1] * gk * (1 - red * 0.5), T.g[2] * gk * (1 - hue * 0.35)],
      silver: silv,
      age: T.a,
      years: era === 'mend' ? 12 : 45,
      wear: p.wear ?? 0.7,
      damp,
      soot,
      run: runK,
      growth: 0,
      repair: era === 'mend' ? 1 : 0,
      spray: site.spray(w.s, -w.up),
      spare: 0,
      board,
      gap,
    };
    LOOK.woodMember(
      {
        p,
        src,
        w,
        era,
        role,
        ord,
        rib,
        chord,
        longR,
        free,
        own: own_,
        kind,
        line,
        stand,
        r: [r1, r2, r3, r4],
        sim: R_,
        k,
        site,
        ctx: wctx,
        st: wctx.st,
        T,
        i,
        J,
        lam,
        inner,
        foot,
        back,
        gk,
        z,
        lot,
        camp,
        d0: depth0,
        s0,
        lat0,
        dlat,
        ds,
        faceN: [
          [ns0, nl0, ay[1]],
          [ns1, nl1, az[1]],
          [-ns0, -nl0, -ay[1]],
          [-ns1, -nl1, -az[1]],
        ],
        strip: (f, t) => ((my + f) * AW + mx + t) * 4,
        cast: (t) => ((cast0 + Math.floor(i / SPER)) * AW + mx + t) * 4,
      },
      wr,
    );
    putWood(A, wood0, i, p, wr);
    F[a] = 10 + kind;
    F[a + 1] = ply ? ply[0] : 1;
    F[a + 2] = ply ? ply[1] : 1;
    F[a + 3] = base;
    F[a + 4] = wr.core[0];
    F[a + 5] = wr.core[1];
    F[a + 6] = wr.core[2];
    F[a + 7] = wr.silver;
    F[a + 8] = i;
    F[a + 9] = wr.board;
    F[a + 10] = lam ? lamAt : 0;
    F[a + 11] = flags;
    F[a + 12] = wr.grey[0];
    F[a + 13] = wr.grey[1];
    F[a + 14] = wr.grey[2];
    F[a + 15] = wr.age;
    F[a + 24] = wr.gap;
    F[a + 25] = kind === 4 || line ? 20 : w.above - dc;
    F[a + 26] = shade;
    F[a + 27] = back;
    F[a + 28] = depth0;
    F[a + 29] = s0;
    F[a + 30] = ds;
    F[a + 31] = wr.stOff ?? (r1 - 0.5) * (lam ? 0 : 1.2) + (lam ? 0 : latC * 0.5);
    //
    X[i * 2] = wr.soot;
    X[i * 2 + 1] = Math.round(sat(wr.zk ?? wr.damp) * 255) * 256 + (wr.noRun ? 0 : Math.round(sat(wr.run / 1.3) * 255));
    p.skin = old.n + i;
  }
  LOOK.woodEnd(wctx);
  wx.atlas = atlas;
  wx.h = base + rows;
  if (W.cage) W.cage[14] = D.cbGain2 ?? 1;
  const n0 = old.n;
  //
  const irons = [];
  if (D.forge !== 0 && !globalThis.BRIDGE_BAKE)
    for (const p of rest)
      if (p.mat === MAT.IRON && p.gflag === 1 && forged(p, K, SHAPE)) {
        p.skin = n0 + n;
        p.still = 1;
        p.quiet = 1;
        irons.push(p);
      }
  const nIron = irons.length,
    bolted = boltedPlates(irons, SHAPE, dot);
  W.skin = {
    n: n0 + n + 1,
    split: old.split,
    put(p, Fo, Uo, o, b) {
      const i = p.skin - n0;
      if (i < 0) return old.put(p, Fo, Uo, o, b);
      if (i === n) {
        Uo[o + 16] = (Uo[o + 16] & ~15) >>> 0; //
        Fo[o + 29] = 2 + b + p.skin;
        Fo[o + 30] = p.vis1 ?? 1;
        Fo[o + 28] = bolted.has(p) ? 1 : 0;
        Fo[a0(b, p)] = 20;
        Fo[a0(b, p) + 3] = base;
        return;
      }
      const a = (b + p.skin) * 32;
      Uo[o + 17] = XO[i * 2];
      Uo[o + 22] = XO[i * 2 + 1]; //
      Fo[o + 28] = X[i * 2];
      Fo[o + 29] = 2 + b + p.skin;
      Fo[o + 30] = X[i * 2 + 1];
      Uo.set(U.subarray(i * 32, i * 32 + 32), a);
    },
  };
  wx.stats.cbSkin = {
    iron: nIron,
    cast: hasCast,
    members: n,
    ms: Math.round(performance.now() - t0),
    rows,
    joints: hits,
    missed: miss,
    sim: simHits,
  };
}
