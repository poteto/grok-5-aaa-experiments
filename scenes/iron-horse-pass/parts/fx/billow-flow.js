//
//
//
import { add, sub, mul, mad, dot, cross, norm, len, clamp, mix, smooth, hash, qrot, apply, isV3 } from './util.js';
import { tempo, surge, BREATHS, wind, win, CUT, LENGTH } from '../../lib/billow-tempo.js';

import { STEAM, PLACED, SHAPE } from './billow-stage.js';

export const FLOW = {
  //
  reach: 3.0,
  duty: 0.4,
  life: 2.7,
  size: 0.72,
  tau: 0.62,
  carry: 0.3,
  carryT: 0.35,
  lift: 0.3,
  lean0: -0.85,
  lean: -0.95,
  wide0: 2.0,
  wide: 2.8,
  back: 1.0,
  jet: 5.5,
  space: 0.7,
  light: 0.55,
  lightLife: 0.65,
  bright: 1.4,
  gHead: 1.75,
  gHeadT: 2.6,
  gLink: 1.3,
  gLight: 0.9,
  gGap: 0.3,
  gGrow: 0.6,
  gJet: 0.8,
  gStr: 1.9,
  gHalo: 0.5,
  gTail: 1.4,
  gBack: 1.8,
  gSide: 0.15,
  gEnd: 0.4,
  gFl: 0.28,
  gH: 0.55,
  gHid: 0.8,
  //
  rLean: -1.15,
  rBack: 2.8,
  rCarry: 0.5,
  rWide: 2.0,
  rIn: 3.2,
  rSize: 1.05,
  rH: 0.95,
  rLift: 1.4,
  rFl: 0.44,
  rStr: 1.5,
  rBody: 1.05,
  rBodyS: 1.55,
  rField: 0.6,
  rJet: 0.7,
  rBright: 0.25,
  rHold: 0.2,
  rEnd: 1.0,
  rEase: 0.3,
  rEro: 0.6,
  rInK: 1.0,
  rTau: 0.7,
  rOut: 0.8,
  spill: 0.0,
  spillLife: 1.6,
  wrap: 0.9,
  //
  vSpill: 0.0,
  vFall: 1.05,
  vBack: 1.6,
  vSize: 1.04,
  vH: 1.5,
  vStr: 1.5,
  vTau: 0.75,
  vLoose: 0.6,
  vSoft: 1.0,
  vHalo: 0.4,
  vField: 0.7,
  vEase: 0.25,
  //
  slipK: 1.0,
  slipTau: 0.25,
  slipReach: 5.0,
  slipFar: 0.32,
  slipWisp: 0.14,
  slipVeil: 0.04,
  bleed: 1.2,
  slipAmt: 0.72,
  slipSize: 0.85,
  slipLift: 0.22,
  slipClear: 0.8,
  slipMid: 0.7,
  slipBleed: 1.0,
  slipBeat: 0.75,
  slipPh: 0.4,
  sAmt: 0.3,
  sSize: 0.2,
  sBreath: 0.28,
  sBreathS: 0.12,
  sTravel: 0.05,
  sJet: 0.55,
  sHead: 1.2,
  sHeadS: 1.0,
  sVeil: 0.85,
  sFarV: 0.7,
  sBright: 0.0,
  sRise: 0.05,
  sFar: 0.55,
  sUp: 0.3,
  sIn: 0.2,
  sDamp: 0.4,
  sCull: 1,
  sHG: 0.2,
  sHC: 0.2,
  sHV: 0.85,
  sHR: 1.5,
  //
  sHaze: 0.8,
  sHazeS: 1.05,
  sHazeT: 0.5,
  sFill: 0.35,
  sEro: 0.7,
  //
  dReach: 3.8,
  dSize: 1.25,
  dTau: 0.55,
  dLife: 2.6,
  dHover: 0.0,
  dSpace: 0.8,
  dCarry: 0.3,
  dBack: 3.6,
  dEnd: 0.6,
  dFl: 0.15,
  dJet: 0.6,
  dIn: 10.0,
  dInK: 1.0,
  dHead: 1.0,
  dHeadT: 2.8,
  dStr: 2.4,
  dStrT: 2.0,
  dStrN: 3,
  dSpan: 1.0,
  dGap: 0.4,
  dAlt: 0.2,
  dOut: 0.5,
  dFar: 0.5,
  dFib: 1.0,
  dLobe: 3,
  dLight: 0.7,
  dGrow: 0.5,
  dFade: 0.45,
  dThin: 0.6,
  dWide: 0.45,
  dAge: 1.2,
  dDist: 1.0,
  dSide: 1.0,
  dDeep: 0,
  //
  dSep: 0.3,
  dSepL: 0.8,
  //
  hSize: 1.02,
  hUp: 0.0,
  hFringe: 0.2,
  hLight: 0.6,
  hLife: 0.85,
  //
  hRoll: 0.0,
  hOut: 0.0,
  hBelow: 1.0,
  hFull: 1.0,
  //
  jRag: 0.8,
  jWave: 1.2,
  jWide: 1.8,
  jTau: 0.9,
  jPuff: 0.7,
  jOpen: 0.5,
  jFar: 0.4,
  jNear: 0.9,
  jNearT: 0.85,
  jFlare: 0.07,
  sYoung: 0.8,
  sGy: -0.04,
  sGf: 0.4,
  sRound: 0.95,
  sLift: 0.1,
  //
  nTau: 1.45,
  nFar: 1.9,
  nHead: 2.2,
  nHaze: 0.0,
  nSize: 1.0,
  nClimb: 0.45,
  nClear: 0.5,
  nBreath: 0.0,
  nBreathS: 0.0,
  nFill: 0.0,
  nJet: 1.0,
  nRise: 0.0,
  nJetT: 1.3,
  nBleed: 0.8,
  nRound: 0.8,
  //
  wStr: 0.9,
  wFlat: 0.15,
  wThin: 0.85,
  wEro: 0.3,
  wK: 1.0,
  wN: 1.0,
  wLen: 3.0,
  wWid: 0.9,
  wFine: 1.0,
  wLife: 1.2,
  wUp: 0.8,
  wNear: 1.2,
  wGnd: 1.2,
  wVia: 2.0,
  wDeck: 1.0,
  //
  bGapN: 0.95,
  bDurN: 0.35,
  bLifeN: 1.7,
  bSizeN: 1.8,
  bTauN: 2.5,
  bStrN: 1.9,
  bFarN: 0.0,
  bInN: 0.45,
  bKN: 0.42,
  bJetN: 0.0,
  bJN: 0.4,
  bWN: 0.0,
  bBN: 0.5,
  bHoldN: 0.45,
  bPowN: 1.6,
  bGrowN: 0.7,
  bEroN: 0.4,
  bGapR: 0.85,
  bDurR: 0.3,
  bLifeR: 2.3,
  bSizeR: 1.55,
  bTauR: 2.1,
  bStrR: 2.3,
  bFarR: 0.0,
  bInR: 0.3,
  bKR: 0.75,
  bJetR: 0.85,
  bJR: 0.14,
  bHoldR: 0.25,
  bPowR: 1.3,
  bGrowR: 0.6,
  bEroR: 0.6,
  bGapD: 0.8,
  bDurD: 0.16,
  bLifeD: 2.2,
  bSizeD: 0.65,
  bTauD: 0.8,
  bStrD: 2.4,
  bND: 2,
  bInD: 0.12,
  bKD: 1.0,
  bJetD: 0.85,
  bJD: 0.12,
  bHoldD: 0.3,
  bPowD: 1.8,
  bGrowD: 0.5,
  bEroD: 0.6,
  bLifeV: 1.05,
  bTauV: 1.5,
  bSpaceV: 0.45,
  bResN: 0.03,
  bFeedN: 1.3,
  bFeedT: 1.1,
  bUpN: 0.22,
  bDnN: 0.4,
  //
  safety: 1.0,
  sH: 0.9,
  whistle: 1.0,
  wH: 1.4,
  wH2: 1.9,
  wHold: 0.3,
  inj: 1.0,
  aux: 1.0,
  bWk: 0.5,
  bWkN: 0.6,
  bLate: 0.3,
  bHeadE: 0.5,
  bKeepN: 0.1,
  bTilt: 0.12,
  //
  jLen: 1.6,
  vShare: 0.6,
  vVeil: 0.2,
  vVeilS: 1.35,
  hGrad: 0.5,
  jD: 0.3,
  jTight: 0.7,
  jHold: 0.15,
  jFade: 0.45,
  jSharp: 0.8,
  jBias: 1.5,
  jK: 1.2,
  jK1: 0.55,
  jDur: 1.2,
  jNeck: 0.4,
  jNeckL: 4.5,
  jThrust: 0.5,
  jBody: 0.4,
  jT1: 0.6,
  jThrustN: 0.7,
  jFeedL: 1.1,
  jFeedW: 0.95,
  jFeedK: 1.1,
  jFeedT: 0.95,
  jFeedS: 1.9,
  jRib: 0.29,
  jSharpN: 0.25,
  //
  hIn: 0.42,
  hInN: 0.5,
  hInD: 0.2,
  hHold: 0.55,
  hEnd: 1.5,
  hHoldN: 0.6,
  hEndN: 1.2,
  hPass: 0.4,
  hPassN: 0.1,
  hY: 0.05,
  hYN: 0.05,
  hB: 1.1,
  hBN: 1.15,
  hLod: 0.5,
  hLodN: 0.3,
  hEro: 0.15,
  hEroN: 0.1,
  hGrow: 0.7,
  hGrowT: 0.6,
  hGrowN: 0.9,
  hGrowTN: 0.5,
  hFlat: 0.2,
  hFlatY: 0.15,
  hStr: 0.15,
  hStrN: 0.05,
  hFlatN: 0.95,
  hSpin: 1.0,
  hRot: 1.2,
  //
  hFeath: 1.0,
  hFeath2: 0.9,
  bFeath: 0.6,
  fA0: 0.3,
  fA1: 0.6,
  //
  t0: 0.5,
  t1: 1.3,
  tN0: 0.6,
  tN1: 1.1,
  tFall: 0.9,
  tFallT: 0.8,
  tFallN: 0.7,
  tFallTN: 0.55,
  tFallD: 0.85,
  tComp: 1.2,
  tDrift: 1.8,
  tDriftD: 2.0,
  tDriftN: 0.6,
  tShear: 2.5,
  tShearN: 0.6,
  tSink: 0.3,
  tLow: 0.5,
  tFl: 0.3,
  tGrow: 0.7,
  tStr: 0.7,
  tStrN: 0.3,
  tFlat: 0.25,
  tFlatN: 0.12,
  tEro: 0.2,
  tEroN: 0.2,
  tEroD: 0.12,
  tB: 0.85,
  tBN: 0.95,
  tField: 1.2,
  tG: 0.6,
  tGuard: 0.85,
  tClimb: 0.95,
  tClimbL: 0.35,
  tStrandN: 3,
  tStrandL: 0.8,
  tStrandU: 0.3,
  tWispS: 0.8,
  tWispSz: 0.85,
  tWispP: 0.8,
  tWispH: 0.2,
  clear: 0.8,
  wind: 1.0,
  dSoft: 0.4,
  gSoft: 0.8,
};

//
const TB = [0, 1, 2],
  TROLL = 3,
  TW = [4, 5],
  TS = [6, 7],
  TM = [0, 1, 6, 7];
const flat = (v) => norm([v[0], 0, v[2]]);

export function makeFlow(ctx, W, steam) {
  const F0 = FLOW;
  let F = FLOW;
  const knob = (k, n) => {
    const d = n === 'shift' ? 0 : 1,
      v = ctx.param ? +ctx.param(`fx.billow.${k}.${n}`, d) : d;
    return d ? STEAM[k][n] * v : STEAM[k][n] + v;
  };
  const tr = ctx.train,
    ph = ctx.physics || {},
    L = ctx.layout || {},
    A = tr.anchors || {};
  const dur = L.DURATION || 35,
    durX = Math.max(dur, LENGTH || 0, Number.isFinite(ph.duration) ? Math.min(ph.duration, 120) : 0),
    T0 = -9,
    T1 = durX + 1,
    HZ = 30,
    NP = Math.ceil((T1 - T0) * HZ) + 2;
  //
  const cache = new Float32Array(NP * 12),
    spd = new Float32Array(NP),
    stn = new Float32Array(NP);
  for (let i = 0; i < NP; i++) {
    const t = T0 + i / HZ,
      P = tr.pose(0, t),
      q = tr.state(t);
    cache.set(
      [
        ...P.position,
        ...qrot(P.quaternion, [1, 0, 0]),
        ...qrot(P.quaternion, [0, 1, 0]),
        ...qrot(P.quaternion, [0, 0, 1]),
      ],
      i * 12,
    );
    spd[i] = q.speed || 0;
    stn[i] = q.s;
  }
  const ci = (t) => clamp((t - T0) * HZ, 0, NP - 1.001);
  const at = (t, l) => {
    const f = ci(t),
      i = f | 0,
      u = f - i,
      a = i * 12,
      b = a + 12,
      o = [0, 0, 0];
    for (let c = 0; c < 3; c++)
      o[c] = mix(
        cache[a + c] + cache[a + 3 + c] * l[0] + cache[a + 6 + c] * l[1] + cache[a + 9 + c] * l[2],
        cache[b + c] + cache[b + 3 + c] * l[0] + cache[b + 6 + c] * l[1] + cache[b + 9 + c] * l[2],
        u,
      );
    return o;
  };
  const axis = (t, k) => {
    const a = (ci(t) | 0) * 12 + 3 + k * 3;
    return [cache[a], cache[a + 1], cache[a + 2]];
  };
  const speedAt = (t) => spd[ci(t) | 0],
    sAt = (t) => {
      const f = ci(t),
        i = f | 0;
      return mix(stn[i], stn[i + 1], f - i);
    };
  const anc = (n, d) => (isV3(A[n]) ? Array.from(A[n]).slice(0, 3) : d);
  //
  const wk = ctx.works || {},
    asc = wk.ascent,
    deck = wk.deck || {};
  const ds0 = Number.isFinite(deck.s0) ? deck.s0 : W.s0,
    ds1 = Number.isFinite(deck.s1) ? deck.s1 : W.s1;
  const terr = (x, z) => {
    const T = ctx.terrain;
    let h = T?.heightAt?.(x, z);
    const s = T?.surfaceAt?.(x, z);
    if (!Number.isFinite(h)) h = Number.isFinite(s) ? s : -1e4;
    else if (Number.isFinite(s) && s > h - 1.5) h = s;
    const w = T?.waterAt?.(x, z);
    return w && w.y > h ? w.y : h;
  };
  const site = (s) => {
    const f = W.frame(s),
      X = flat(f.f),
      Z = flat(f.r);
    const g = (lat) => terr(f.p[0] + Z[0] * lat, f.p[2] + Z[2] * lat) - f.p[1];
    let open = s > ds0 - 1 && s < ds1,
      half = W.deckHalf,
      top = W.deckTop,
      solid = false;
    if (asc && s > asc.s0 && s < asc.s1) {
      //
      half = asc.deckHalf ?? (asc.solid === false ? half : 2.7);
      top = Number.isFinite(asc.deckTop) ? -Math.abs(asc.deckTop) : top;
      if (asc.solid === false) open = true;
      else {
        open = false;
        solid = true;
      }
    } else if (!open && g(3.5) < -8 && g(-3.5) < -8) open = true;
    return { f, X, Z, g, open, half, top, solid };
  };
  //
  const slips = (ph.slips || []).filter((s) => Number.isFinite(s.t0) && Number.isFinite(s.t1));
  const tS = Number.isFinite(CUT.slip) ? CUT.slip : slips[0] ? slips[0].t0 + 0.86 : null;
  const slipBeg = tS === null ? 99 : tS - 2.36,
    slipEnd = tS === null ? -99 : Math.max(tS + 0.8, Math.min(tS + 3, (CUT.reveal?.[0] ?? tS + 1.7) + 0.05));
  const slipAt = (t) =>
    tS === null
      ? 0
      : smooth(slipBeg - 0.3, slipBeg + 0.3, t) * (1 - smooth(slipEnd - 0.25, slipEnd + 0.25, t)) * F.slipK;
  const guardAt = (t) => smooth(slipBeg - 0.3, slipBeg + 0.6, t) * (1 - smooth(slipEnd - 0.1, slipEnd + 0.9, t));
  //
  const beat0 = (tS ?? 0) + F.slipPh;
  const swellAt = (t) => {
    const u = (t - beat0) / F.slipBeat + 1000,
      f = u - Math.floor(u);
    return smooth(0, F.sUp, f) * (1 - smooth(F.sUp + 0.06, 0.97, f));
  };
  const swellK = (t, k = F.sAmt) => mix(1 - k, 1 + k, swellAt(t));
  //
  const [q0, q1] = (CUT.quiet !== false && CUT.rockfall) || [1e9, 1e9];
  const hush = (t) => 1 - win(t, q0 - 0.4 + F.rHold, q1, 0.7 - F.rHold * 0.5, 0.3);
  //
  const cocks = [
    ['cockFrontR', 0, [-3.51, 0.24, 1.17]],
    ['cockFrontL', 1, [-3.51, 0.24, -1.17]],
    ['cockRearR', 2, [-4.33, 0.24, 1.17]],
    ['cockRearL', 3, [-4.33, 0.24, -1.17]],
  ].map(([n, k, d]) => ({ n, k, p: anc(n, d), side: Math.sign(anc(n, d)[2]) || 1, rear: k >= 2 }));
  const strokes = [];
  const DT = 0.05,
    lastHeavy = { 1: -99, '-1': -99 },
    nHeavy = { 1: 0, '-1': 0 };
  let lastSpill = -99;
  //
  let tB = CUT.trestle ?? 15.7;
  for (let i = 0; i < NP; i++)
    if (stn[i] >= ds0) {
      tB = T0 + i / HZ;
      break;
    }
  //
  const holdR =
    CUT.reveal && F.rHold > 0
      ? (t) =>
          t > CUT.reveal[0] && t < CUT.reveal[1] + F.rHold ? BREATHS.cocks(Math.max(CUT.reveal[0], t - 2 * F.rHold)) : 0
      : () => 0;
  const cocksAt = (t) => Math.max(BREATHS.cocks(t), holdR(t)) * (1 - win(t, q0 - 0.1 + F.rHold, q1, 0.3, 0.3));
  const wins = [];
  {
    let w = null;
    for (let t = T0; t < T1; t += 0.05) {
      const on = cocksAt(t) > 0.02;
      if (on && !w) wins.push((w = { a: t, b: t, k: 0 }));
      if (on) {
        w.b = t + 0.05;
        w.k = Math.max(w.k, cocksAt(t));
      } else w = null;
    }
  }
  const winAt = (t) => wins.find((w) => t >= w.a - 0.1 && t <= w.b + 0.1) || { a: t, b: t + 3, k: 1 };
  //
  const until = (t) => (t < q0 ? q0 + 0.3 + F.rHold : 1e9);
  const beats = [];
  let prev = null;
  for (let t = T0 + 0.5; t < durX; t += 1 / 120) {
    const q = tr.state(t),
      b = Math.floor(q.beats ?? (q.crank ?? 0) / (Math.PI / 2));
    if (prev !== null && b !== prev) beats.push({ t, b, q });
    prev = b;
  }
  const evs = [];
  for (const e of beats) {
    const o = cocksAt(e.t);
    if (o <= 0.12) continue;
    const c = cocks[((e.b % 4) + 4) % 4],
      near = slipAt(e.t) > 0.5;
    evs.push({ ...e, o, c, mode: near ? 1 : 0 });
    //
    if (near && (e.t < slipBeg + 0.4 || e.t > slipEnd - 1.0)) evs.push({ ...e, o, c, mode: 2 });
  }
  //
  for (const w of wins)
    if (w.a > T0 + 1) {
      const e = beats.findLast((e) => e.t < w.a + 0.1 && e.t > w.a - 0.4);
      if (e && !evs.some((v) => Math.abs(v.t - e.t) < 0.01))
        evs.push({
          ...e,
          t: Math.max(e.t, w.a),
          o: Math.max(0.5, cocksAt(e.t)),
          c: cocks[((e.b % 4) + 4) % 4],
          mode: 0,
        });
    }
  //
  if (tS !== null && F.sHead > 0)
    for (let i = Math.ceil((slipBeg + 0.2 - beat0) / F.slipBeat); ; i++) {
      const t = beat0 + (i + 0.08) * F.slipBeat;
      if (t > slipEnd - 0.1) break;
      const o = cocksAt(t);
      if (o > 0.12 && slipAt(t) > 0.5)
        for (const k of [2, 3])
          evs.push({ t: t + (k - 2) * 0.05, b: 60000 + i * 4 + k, q: tr.state(t), o, c: cocks[k], mode: 3 });
    }
  evs.sort((a, b) => a.t - b.t);
  //
  {
    const tN = tS !== null ? tS - 1.3 : 1e9,
      tR = CUT.reveal?.[0] ?? tN + 3,
      tH = CUT.hero?.[0] ?? tB;
    const keep = [];
    let lastN = -99,
      lastR = -99,
      lastD = -99,
      nD = 0,
      wD = null;
    const pair = (e, mode, kind) => {
      for (const k of [2, 3]) keep.push({ ...e, b: e.b * 2 + k + 20000, c: cocks[k], mode, burst: kind });
    };
    for (const e of evs) {
      if (e.mode === 3) continue;
      const isOpen = e.t > tB - 3 && site(e.q.s - 4).open;
      if (isOpen) {
        const w = winAt(e.t);
        if (w !== wD) {
          wD = w;
          nD = 0;
          lastD = -99;
        }
        const from = w.a < tH + 1 && w.b > tH ? Math.max(w.a, tH + 0.15) : w.a;
        if (e.mode !== 0 && e.mode !== 1) continue;
        if (nD < F.bND && e.t >= from && e.t - lastD >= F.bGapD) {
          lastD = e.t;
          nD++;
          pair(e, 0, 'D');
        }
        continue;
      }
      if (e.t < tN - 0.35) {
        keep.push(e);
        continue;
      }
      if (e.mode === 2) continue;
      if (e.t < tR - 0.25) {
        if (e.t - lastN >= F.bGapN) {
          lastN = e.t;
          pair(e, 1, 'N');
        }
      } else if (!PLACED.length && e.t - lastR >= F.bGapR) {
        lastR = e.t;
        pair(e, e.t < tR ? 2 : 0, 'R');
      }
    }
    PLACED.forEach(([st, t1, hs, hl, hw], i) => {
      const t = t1 + knob(st, 'shift'),
        q = tr.state(t),
        op = site(q.s - 4).open;
      pair({ t, b: 900 + i * 7, q, o: 1, pl: { st, hs, hl, hw } }, t < tR ? 2 : 0, op ? 'D' : 'R');
    });
    for (const e of keep)
      if (!e.pl) {
        const d = knob(e.burst === 'N' ? 'close' : e.burst === 'D' ? 'gorge' : e.burst ? 'reveal' : 'viaduct', 'shift');
        if (d) {
          e.t += d;
          e.q = tr.state(e.t);
        }
      }
    keep.sort((a, b) => a.t - b.t);
    evs.length = 0;
    evs.push(...keep);
  }
  for (const e of evs) strokes.push(makeStroke(e.c, e.t, e.o, e.q, e.b, e.mode, e.burst, e.pl));
  function makeStroke(c, t0, o, q, b, mode, burst, pl) {
    const stg = burst ? pl?.st || (burst === 'N' ? 'close' : burst === 'D' ? 'gorge' : 'reveal') : 'viaduct',
      SH = SHAPE[stg];
    const kS = knob(stg, 'size') * (SH ? SH.size : 1) * (pl?.hs || 1),
      kD = knob(stg, 'dens'),
      kT = (mode === 1 ? kD : 1) * (SH ? SH.tau : 1),
      kL = knob(stg, 'life') * (SH ? SH.life : 1),
      kB = knob(stg, 'bright');
    const hlift = SH ? SH.lift * (pl?.hl || 1) : 0,
      tm = SH ? SH.trim : 0,
      T_ = (a, b) => mix(a, b, tm);
    const R = (k) => hash(b * 7 + 1000, k),
      sc = tempo(t0),
      sg = Math.min(1.3, surge(t0));
    const s = q.s + c.p[0],
      S0 = site(s),
      X = S0.X,
      Z = mul(S0.Z, c.side),
      V = Math.max(0, q.speed || 0);
    const org = at(t0, c.p),
      gap = 2 / Math.max(1.5, q.beatRate || 4);
    const open = S0.open,
      solid = S0.solid,
      slip = open ? 0 : slipAt(t0),
      near = (mode === 1 || mode === 3) && !open,
      hid = mode === 2,
      surgeH = mode === 3 && near;
    const wn = winAt(t0),
      tEnd = wn.b,
      lim = until(t0) - t0;
    const hero = open && CUT.hero ? win(t0, CUT.hero[0] - 1.8, CUT.hero[1] + 0.8, 0.8, 1.0) : 0;
    const rev =
      burst === 'R' ? 1 : !open && !near && CUT.reveal ? win(t0, CUT.reveal[0] - 1.6, CUT.reveal[1] + 1, 0.6, 0.5) : 0;
    //
    //
    const fast = open ? 0 : smooth(4.2, 5.0, V);
    const spacing =
      (open ? F.dSpace : solid ? F.bSpaceV : F.space * mix(0.5, 1, fast)) * (0.9 + 0.2 * R(3)) * (sg > 0.6 ? 0.9 : 1);
    const heavy =
      near ||
      !!burst ||
      (t0 - lastHeavy[c.side] > spacing && t0 - lastHeavy[-c.side] > (open ? F.dGap : F.gGap * fast));
    if (heavy) {
      lastHeavy[c.side] = near ? -99 : t0;
      nHeavy[c.side]++;
    }
    const nh = nHeavy[c.side];
    //
    const oo = open || pl ? o : Math.max(o, wn.k * (1 - smooth(tEnd - 0.7, tEnd, t0)));
    const pw = clamp(
      (heavy ? 1.0 + 0.35 * R(1) : F.light * (0.8 + 0.4 * R(1))) *
        (0.6 + 0.4 * sc.effort) *
        (1 + (near ? 0.25 : 0.2) * sg) *
        mix(0.4, 1, oo),
      0.3,
      1.7,
    );
    const wd = mul(wind(t0), F.wind * (open ? 0.4 : 0.6)),
      wx = dot(wd, X),
      wz = dot(wd, Z);
    const lat0 = Math.abs(c.p[2]),
      y0 = c.p[1];
    const prof = new Float32Array(40);
    let edge = 99;
    for (let i = 0; i < 40; i++) {
      const lat = i * 0.5;
      let g = S0.g(lat * c.side);
      if (solid) {
        if (lat <= S0.half) g = S0.top;
        prof[i] = g;
        continue;
      }
      if (!open) {
        const crown = S0.top - 0.05 - Math.max(0, lat - 1.5) * 0.6;
        if (lat < 2.6) g = Math.max(g, crown);
      }
      prof[i] = g;
      if (edge === 99 && lat > 2 && g < -2.0) edge = lat;
    }
    if (solid) edge = S0.half;
    const G0 = (lat) => {
      const f = clamp(Math.abs(lat) * 2, 0, 38.99),
        i = f | 0;
      return mix(prof[i], prof[i + 1], f - i);
    };
    const G = solid
      ? (lat) =>
          Math.abs(lat) <= S0.half
            ? S0.top
            : Math.min(S0.top, prof[Math.min(39, Math.max(Math.floor(S0.half * 2) + 1, Math.round(Math.abs(lat) * 2)))])
      : G0;
    const base = [org[0] - Z[0] * lat0, org[1] - y0, org[2] - Z[2] * lat0];
    const toW = (x, y, z) => [base[0] + X[0] * x + Z[0] * z, base[1] + y, base[2] + X[2] * x + Z[2] * z];
    const D = burst
      ? F['bDur' + burst] * (burst === 'R' ? T_(1, F.jDur) : 1)
      : clamp(gap * (near ? 0.7 : F.duty), 0.12, 0.4);
    const S = {
      c,
      t0,
      o,
      X,
      Z,
      V,
      open,
      solid,
      deep: open ? Math.max(F.dDeep, smooth(15, 35, -S0.g(0))) : 0,
      half: S0.half,
      top: S0.top,
      slip,
      near,
      hid,
      hero,
      rev,
      surgeH,
      heavy,
      pw,
      D,
      edge,
      paths: [],
      P: [],
      end: t0,
      seed: R(9),
      toW,
      G,
      y0,
      lat0,
      by: base[1],
      burst,
      SH,
      kB,
      kD,
      stg,
      tm,
    };
    //
    const deep = open ? smooth(15, 40, -S0.g(0)) : 0;
    const life = burst
      ? Math.min(lim, F['bLife' + burst] * kL)
      : kL *
        Math.min(
          lim,
          (open
            ? Math.min(F.dLife * mix(0.9, 1.1, deep), Math.max(1.0, tEnd + F.dEnd - t0))
            : Math.min(
                F.life * mix(0.6, 1, oo),
                t0 < slipBeg + 1
                  ? Math.max(1.2, slipBeg + 1.8 - t0)
                  : Math.max(1.2, tEnd + mix(F.gEnd, F.rEnd, rev) - t0),
              )) *
            (0.9 + 0.2 * R(2)) *
            (heavy ? 1 : F.lightLife),
        ) *
        (solid ? F.bLifeV : 1);
    const aim =
      (pl?.hw || 0) +
      mix(solid ? mix(-1.0, -0.85, F.vLoose) : mix(F.lean0, F.lean, fast), F.rLean, rev) +
      (c.rear ? -0.15 : 0.12) +
      (R(4) - 0.5) * 0.45;
    const size =
      (burst ? 1 : kS) *
      (open
        ? F.dSize * mix(0.85, 1.15, deep)
        : near
          ? 0.62 * F.slipSize * mix(0.7, 1, o)
          : F.size *
            mix(0.8, 1, oo) *
            (solid ? F.vSize : mix(0.95, 1.12, fast)) *
            (hid && !burst ? F.gHid : 1) *
            mix(1, F.rSize, rev)) *
      (0.6 + 0.45 * pw) *
      (0.8 + 0.2 * sc.mass);
    const rate = surgeH || burst ? 1 : clamp(gap / 0.5, 0.45, 1.2);
    const zMax = solid
      ? Math.max(lat0 + 0.3, S0.half - 0.5)
      : Math.max(lat0 + 0.6, Math.min(edge - 0.6, lat0 + mix(mix(F.wide0, F.wide, fast), F.rWide, rev)));
    const path = (kind, k) => {
      const r = (j) => hash(b * 31 + k * 7 + 5000, j);
      let x = 0,
        y = y0,
        z = lat0,
        vx = 0,
        vy = 0,
        vz = 0,
        drag = 4,
        lf = life,
        buoy = 0,
        hover = 0.35,
        zt = 0,
        carry = V * F.carry,
        cT = F.carryT;
      const sp = 18 * (0.75 + 0.3 * pw);
      if (open) {
        const reach = F.dReach * (0.7 + 0.4 * pw) * (burst ? 0.7 * Math.sqrt(kS) : 1);
        drag = sp / reach;
        carry = V * (burst ? 0.6 : F.dCarry);
        cT = 0.45;
        //
        const alt = nh % 2 ? 1 : 0;
        const a0 = -1.15 + (R(5) - 0.5) * 0.25,
          z0 = S0.half + 0.1 + alt * F.dOut + 0.4 * R(6),
          h0 = F.dHover + alt * F.dAlt + (R(7) - 0.5) * 0.3;
        const a = a0 + (r(1) - 0.5) * 0.3,
          m = 0.85 + 0.25 * r(2);
        vx = Math.sin(a) * sp * m;
        vz = Math.cos(a) * sp * m;
        zt = z0 + (r(5) - 0.5) * 0.8;
        hover = h0 + (r(3) - 0.5) * 0.4;
        buoy = 0.05 + 0.15 * r(4) + hlift * 0.5;
        if (kind === 'head') {
          vx = Math.sin(a0) * sp * 1.1;
          vz = Math.cos(a0) * sp * 1.1;
          zt = z0;
          hover = h0 + hlift * 0.5;
          buoy = 0.1 + hlift * T_(1, F.tLow);
        }
        if (kind === 'strand') {
          zt = z0 + (r(5) - 0.5) * 1.4 * F.dWide;
          hover = h0 + (r(3) - 0.4) * 1.2 * F.dWide;
          buoy = 0.25 * r(4);
        }
      } else if (near) {
        const reach = F.slipReach * (0.7 + 0.4 * pw),
          sw = F.slipLift * (2 * swellAt(t0) - 1);
        drag = sp / reach;
        if (kind === 'rail') {
          vx = -sp * (0.8 + 0.4 * r(1));
          vz = sp * 0.1;
          vy = -0.5;
          hover = 0.18 + 0.25 * r(3) + (burst ? 0.15 : 0.4 * sw);
          zt = 1.2 + 0.25 * r(2);
          lf = burst ? Math.max(1.2, life) : 1.2;
          if (burst && k === 0) hover += hlift * 0.5;
          carry = V * 0.5;
          cT = 0.5;
        } else if (kind === 'surge') {
          vx = -sp * F.sHV;
          vz = sp * 0.1;
          vy = -0.5;
          hover = 0.45;
          zt = 1.3;
          lf = 1.2;
          carry = V * 0.5;
          cT = 0.5;
        } else if (kind === 'under') {
          vx = -3.5 - 4.5 * r(1);
          zt = -2.4 + 1.6 * r(2);
          drag = 2.0;
          hover = (0.6 + 0.8 * r(3)) * (1 + sw);
          buoy = 0.3;
          lf = 1.9;
          carry = V * 0.7;
          cT = 0.6;
        } else {
          vx = -4 - 3 * r(1);
          drag = 2.0;
          hover = (0.8 + 0.6 * r(3)) * (1 + sw);
          buoy = 0.25;
          lf = 1.4;
          carry = V * 0.7;
          cT = 0.6;
          zt = 1.3 + 0.15 * r(2);
        }
      } else {
        const reach = F.reach * mix(1.45, 1.2, fast) * (0.6 + 0.5 * pw) * (burst ? Math.sqrt(kS) : 1);
        drag = sp / reach;
        const a = aim + (r(1) - 0.5) * mix(0.7, 0.4, rev),
          m = 0.8 + 0.4 * r(2) + (solid ? (r(2) - 0.5) * 0.5 * F.vLoose : 0);
        carry *= mix(1, F.rCarry, rev);
        vx = Math.sin(a) * sp * m;
        vz = Math.cos(a) * sp * m;
        vy = -3;
        const gH = mix(F.gH * (solid ? F.vH : 1), F.rH, rev),
          gL = mix(1, F.rLift, rev);
        hover = (0.25 + 0.45 * r(3)) * gH;
        buoy = F.lift * gL * (0.4 + 1.2 * r(4)) * mix(0.5, 0.7, fast);
        //
        const lo = solid ? F.vLoose : 0;
        if (lo > 0) {
          hover *= 1 + lo * (r(3) - 0.5) * 1.6;
          buoy *= 1 + lo * 0.5;
        }
        if (kind === 'head') {
          const hm = 1.15 * (1 + lo * (R(12) - 0.5) * 0.8);
          vx = Math.sin(aim) * sp * hm;
          vz = Math.cos(aim) * sp * hm;
          hover = 0.5 * gH * (1 + lo * (R(13) - 0.5) * 1.6);
          buoy = (F.lift * gL * (1.0 + 0.6 * R(8)) * mix(0.5, 0.7, fast) * (1 + lo * 0.5) + hlift) * T_(1, F.tLow);
          hover += hlift * 0.6;
        }
        if (kind === 'trail') {
          vx = -sp * 0.9;
          vz = sp * 0.3;
          hover = mix(0.25 + lo * 0.5 * r(3), 0.5, rev);
          buoy = mix(0.15 + lo * 0.3 * r(4), 0.4, rev) * T_(1, F.tLow);
          lf = life;
          carry *= mix(0.5, 1, rev);
        }
        if (kind === 'wrap') {
          vx = -4 - 3 * r(1);
          vz = -1.5 - 2.0 * r(2);
          vy = -1;
          drag = 2.2;
          hover = 0.25 + 0.5 * r(3);
          buoy = 0.4;
          lf = life * 0.8;
        }
        if (kind === 'over') {
          vx = -sp * 0.9;
          vz = sp * 0.5;
          vy = -1;
          zt = S0.half + 0.8 + (0.6 + 0.8 * lo) * r(5);
          hover = -F.vFall * (0.7 - 0.4 * lo + (0.6 + 0.8 * lo) * r(3));
          lf = life * 1.4;
          carry *= 0.4;
        }
        if (kind === 'spill') {
          vx = -5 - 2 * r(1);
          vz = (edge - lat0 + 0.5) * drag;
          vy = -1;
          hover = -0.8 - 0.6 * r(3);
          lf = F.spillLife * (0.8 + 0.4 * r(5));
        }
      }
      const n = Math.ceil((lf * 1.5) / DT) + 2,
        pts = new Float32Array(n * 3);
      let cx = carry,
        h = 0;
      const ph1 = r(7) * 6.28,
        ph2 = r(8) * 6.28;
      for (let i = 0; i < n; i++) {
        pts[i * 3] = x;
        pts[i * 3 + 1] = y;
        pts[i * 3 + 2] = z;
        const a = i * DT,
          e = Math.exp(-drag * DT);
        vx = vx * e + wx * (1 - e);
        vz = vz * e + wz * (1 - e);
        cx *= Math.exp(-DT / cT);
        let mx = 0,
          my = 0,
          mz = 0;
        if (open) {
          //
          const k = 5;
          vy += ((hover + buoy * a - y) * k - vy) * (1 - Math.exp(-5 * DT));
          mz = (zt - z) * 1.8 * smooth(0.05, 0.5, a);
          mx = -F.dBack * (burst ? 0.4 : 1) * smooth(0.1, 0.8, a);
          const w = smooth(0.3, 1.5, a) * 0.6;
          mx += Math.sin(a * 1.7 + ph1) * w;
          mz += Math.cos(a * 1.3 + ph2) * w;
          my = Math.sin(a * 2.1 + ph2) * 0.25 * w;
        } else {
          const g = G(z);
          h = mix(h, hover, 1 - Math.exp(-(kind === 'curl' ? 2.2 : kind === 'surge' ? 4 : 3) * DT));
          if (kind === 'over') {
            //
            const out = smooth(S0.half - 0.2, S0.half + 0.6, z);
            const want = Math.max(g + 0.4, mix(S0.top + 0.5, hover, out));
            vy += (clamp((want - y) * 1.6, -2.2, 3) - vy) * (1 - Math.exp(-5 * DT));
            mz = (zt - z) * 1.5 * smooth(0.1, 0.5, a);
            mx = -2.5 * (1 - 0.4 * F.vLoose) * smooth(0.1, 0.8, a) + Math.sin(a * 1.5 + ph1) * 0.4;
            my = Math.sin(a * 2 + ph2) * (0.15 + 0.4 * F.vLoose) * out;
          } else if (kind === 'spill') {
            //
            const want = Math.max(g + 0.5, z > edge - 1.5 ? hover : -0.2);
            vy += (clamp((want - y) * 1.5, -2, 3) - vy) * (1 - Math.exp(-4 * DT));
            mx = -1.2 * smooth(0.2, 0.8, a) + Math.sin(a * 1.5 + ph1) * 0.5;
          } else if (kind === 'rail') {
            vy += ((0.16 + h + 0.15 * a - y) * 4 - vy) * (1 - Math.exp(-8 * DT));
            vz = (zt - z) * 3;
          } else if (kind === 'surge') {
            vy += ((0.16 + h + 0.5 * a - y) * 4 - vy) * (1 - Math.exp(-8 * DT));
            vz = (zt - z) * 3;
            mx = -F.sHR * smooth(0.2, 0.6, a);
          } else if (kind === 'curl' || kind === 'under') {
            const want = Math.max(g, -0.3) + h + buoy * a * 0.6;
            vy += ((want - y) * 2.5 - vy) * (1 - Math.exp(-5 * DT));
            vz = (zt - z) * (kind === 'under' ? 5 : 3);
            if (kind === 'curl') {
              my = Math.sin(a * 3 + ph1) * 0.6 * smooth(0.1, 0.5, a);
              mx = Math.cos(a * 3 + ph1) * 0.6 * smooth(0.1, 0.5, a);
            }
          } else {
            const lim = Math.max(g, -0.7) + h + buoy * Math.max(0, a - 0.4);
            vy += (clamp((lim - y) * 3, -4, 4) - vy) * (1 - Math.exp(-6 * DT));
            //
            if (z > zMax - 0.8 && vz > 0) vz *= mix(1, 0.6, smooth(zMax - 0.8, zMax + 0.3, z));
            if (z > zMax) mz = (zMax - z) * 2;
            mx =
              -F.back *
              mix(solid ? F.vBack : F.gBack, F.rBack, rev) *
              (kind === 'trail' ? mix(1.6 - 0.8 * (solid ? F.vLoose : 0), 1.15, rev) : kind === 'wrap' ? 0.6 : 1) *
              smooth(0.1, 0.6, a);
            if (solid && F.vLoose > 0) {
              mx *= 1 + F.vLoose * (r(14) - 0.5) * 1.2;
              my = Math.sin(a * 2.2 + ph2) * 0.5 * F.vLoose * smooth(0.2, 0.8, a);
            }
            if (!solid && kind !== 'wrap') mz += 0.5 * (1 - 0.6 * rev) * smooth(0.3, 1.5, a) * (z < zMax + 0.5 ? 1 : 0);
          }
        }
        x += (vx + cx + mx) * DT;
        y += (vy + my) * DT;
        z += (vz + mz) * DT;
        if (kind === 'over' && y < S0.top && z < S0.half + 0.3) z = S0.half + 0.3;
        const g = G(z);
        if (!open) {
          if (y < g + 0.05 && kind !== 'rail' && kind !== 'surge') y = g + 0.05;
        } else if (y < g + 0.5) {
          y = g + 0.5;
          vy = 0;
        }
      }
      const P = { kind, pts, n, lf, k };
      S.paths.push(P);
      return P;
    };
    let id = 0;
    const add_ = (pa, o) => {
      const i = id++,
        h = (k) => hash(b * 61 + i, 300 + k);
      const te = o.te ?? D * h(1),
        lf = Math.max(
          0.2,
          Math.min(
            lim - te,
            (o.lf ?? pa.lf) * (o.core ? 1 : burst ? 0.9 + 0.2 * h(2) : near ? 0.75 + 0.5 * h(2) : 0.8 + 0.4 * h(2)),
          ),
        );
      const p = {
        pa,
        tb: t0 + te,
        lf,
        sz: size * (o.sz ?? 1),
        tau: (o.tau ?? F.tau) * (0.7 + 0.3 * pw) * rate * (burst ? 1 : kT),
        take: o.take ?? TB[(h(5) * 3) | 0],
        str: o.str ?? 1.2,
        mode: o.mode ?? 0,
        wisp: !!o.wisp,
        shift: V * te,
        k: o.k ?? 0.85 + 0.3 * h(7),
        th: o.th ?? h(8) * 6.28,
        rr: o.rr ?? 0.3 + 0.7 * h(9),
        off: [h(10) - 0.5, h(11) - 0.5, h(12) - 0.5],
        spread: o.spread ?? 1,
        spin: (h(13) - 0.5) * 1.0,
        sv: (h(14) - 0.5) * 0.5,
        ph0: h(15) * 0.25,
        flip: h(16) < 0.5 ? -1 : 1,
        grow: o.grow ?? 1,
        bright: o.bright ?? 1,
        fade: o.fade ?? (near ? 0.55 : 0.5),
        core: o.core || null,
        thin: o.thin ?? 0.6,
        veil: !!o.veil,
        lt: !heavy,
      };
      S.P.push(p);
      S.end = Math.max(S.end, p.tb + lf);
      return p;
    };
    const H = (k) => hash(b * 61 + id, 900 + k);
    const pick = (A) => A[(H(50) * A.length) | 0];
    const B = F.bright;
    //
    const roll = (pa, o) => {
      const c = {
        te: o.te,
        k: o.k,
        str: o.str ?? 1.25,
        grow: o.grow ?? 0.8,
        fade: o.fade ?? 0.4,
        bright: o.bright ?? B,
        lf: o.lf ?? pa.lf,
        mode: o.mode ?? 0,
        thin: o.thin,
      };
      const core = add_(pa, { ...c, sz: o.sz, tau: o.tau, rr: 0, spread: 0, take: o.take ?? pick(TB), core: true });
      core.core = core;
      const n = o.n ?? 3,
        tk = o.takes || TB;
      for (let j = 0; j < n; j++)
        add_(pa, {
          ...c,
          k: o.k,
          sz: o.sz * (0.42 + 0.25 * H(3)),
          tau: o.tau * (0.65 + 0.3 * H(4)),
          th: (j / n) * 6.28 + H(5) * 1.2,
          rr: (o.rr ?? 1) * (1.5 + 0.7 * H(6)),
          spread: 0.3,
          take: pick(tk),
          core,
          lf: c.lf,
        });
      return core;
    };
    //
    const link = (pa, n, o) => {
      for (let j = 0; j < n; j++)
        add_(pa, {
          te: (o.te ?? 0) + ((o.span ?? D) * (j + H(1))) / n,
          k: mix(o.k0 ?? 0.55, o.k1 ?? 1.05, (j + H(2)) / n),
          sz: o.sz * (0.8 + 0.4 * H(3)),
          tau: o.tau * (0.8 + 0.4 * H(4)),
          take: pick(o.takes || TS),
          str: o.str ?? 1.8,
          mode: o.mode ?? 0,
          spread: o.spread ?? 0.7,
          bright: o.bright ?? B,
          fade: o.fade ?? 0.4,
          lf: o.lf ?? pa.lf,
          grow: o.grow ?? 0.8,
          veil: true,
        });
    };
    if (burst) {
      //
      const sz = F['bSize' + burst] * kS,
        T = F['bTau' + burst] * kT,
        st = SH.str,
        n = 7,
        K = F['bK' + burst] * (burst === 'R' ? T_(1, F.jK) : 1);
      const P2 = near
        ? [path('rail', 0), path('rail', 8)]
        : open
          ? [path('head', 0), path('out', 1)]
          : [path('head', 0), path('trail', 6)];
      const uS = sz * (near ? 0.75 : open ? 0.9 * (pl ? 1.3 : 1) : 1.5),
        uT = (near ? F.slipTau : F.tau) * T * (pl && open ? 2.0 : 1),
        g0 = F['bGrow' + burst],
        br = near ? 1.15 : B;
      let hs0 = 0,
        ht0 = 0;
      //
      if (SH.head > 0) {
        const hl = life * SH.headL,
          hs = uS * SH.headS,
          ht = uT * SH.head;
        hs0 = hs;
        ht0 = ht;
        if (near) {
          //
          [
            [0.0, 1.08, 0.95],
            [0.3, 1.0, 0.8],
            [0.6, 0.9, 0.65],
          ].forEach(([u, kk, ss], i) => {
            const pa = P2[i % 2];
            add_(pa, {
              te: 0.02 + D * u,
              k: K * kk,
              sz: hs * ss,
              tau: ht,
              take: pick([0, 1, 6]),
              str: 1.35 + F.hStrN,
              mode: 7,
              spread: 0.2,
              rr: 0.3,
              bright: F.hBN,
              grow: g0,
              lf: hl,
            }).hd = i ? 2 : 1;
            for (let j = 0; j < 2; j++)
              add_(pa, {
                te: 0.04 + D * u + 0.03 * j,
                k: K * (kk - 0.04 * j),
                sz: hs * ss * (0.55 + 0.2 * H(3)),
                tau: ht * 0.8,
                take: pick([0, 1, 6, 7]),
                str: 1.3 + F.hStrN,
                mode: 7,
                spread: 0.2,
                rr: 1.0 + 0.5 * H(6),
                th: 0.6 + j * 1.6 + H(5),
                bright: F.hBN,
                grow: g0,
                lf: hl,
              }).hd = i ? 2 : 1;
          });
        } else {
          const c0 = roll(P2[0], {
            te: 0.03,
            k: K * 1.1,
            sz: hs,
            tau: ht * 1.1,
            n: 4,
            str: 1.3 + F.hStr * tm,
            rr: 1.0,
            grow: g0,
            lf: hl,
            take: pick([0, 1, 6]),
            takes: [0, 1, 6, 7],
            bright: br * F.hB,
          });
          for (const p of S.P)
            if (p.core === c0) {
              p.hd = 1;
              p.u = 0.1;
            }
          const c1 = roll(P2[1], {
            te: D * 0.45,
            k: K * 0.95,
            sz: hs * 0.75,
            tau: ht * 0.8,
            n: 2,
            str: 1.4 + F.hStr * tm,
            rr: 0.9,
            grow: g0,
            lf: hl,
            take: pick([1, 6, 7]),
            takes: [0, 6, 7],
            bright: br * F.hB,
          });
          for (const p of S.P)
            if (p.core === c1) {
              p.hd = 1;
              p.u = 0.45;
            }
          S.mass = c0;
        }
      }
      for (let j = 0; j < n; j++) {
        const u = j / (n - 1),
          body = (1 - 0.4 * u) * mix(near ? F.bBN : 0.7, 1, smooth(0, 0.4, u));
        add_(P2[j % 2], {
          te: D * u,
          k: K * mix(1.15, burst === 'R' ? T_(0.7, F.jK1) : 0.7, u) * (0.95 + 0.1 * H(2)),
          sz: uS * body * (0.9 + 0.2 * H(3)),
          tau: uT * SH.body * body * (0.85 + 0.3 * H(4)),
          take: pick(near ? (j % 3 === 2 ? [5, 7] : [0, 1, 6, 7]) : j % 3 === 2 ? TW : [6, 7, 4, 5]),
          str: st * (0.9 + 0.25 * H(5)),
          mode: 5,
          spread: near ? 0.6 : 0.45,
          rr: 0.3,
          bright: br,
          grow: g0 * (near ? 1 : T_(1, F.tGrow)),
          fade: near ? 0.45 : 0.35,
          thin: near ? 0.7 : 0.5,
          lf: life * mix(1.05, 0.95, u),
          veil: !near,
        }).u = u;
      }
      //
      if (S.mass && F.vVeil > 0) {
        const c0 = S.mass,
          p = add_(P2[0], {
            te: 0.03,
            k: c0.k,
            sz: hs0 * F.vVeilS,
            tau: ht0 * F.vVeil,
            take: 7,
            str: 1.6,
            rr: 0.6,
            th: 4.2,
            spread: 0,
            core: c0,
            bright: br,
            grow: g0,
            lf: c0.lf,
            veil: true,
          });
        p.hd = 1;
        p.u = 0.1;
        p.halo = 1;
      }
      //
      if (SH.wisp > 0)
        for (let j = 0; j < 4; j++)
          add_(P2[j % 2], {
            te: D * (0.2 + 0.8 * H(1)),
            k: K * (0.8 + 0.5 * H(2)),
            sz: uS * (0.8 + 0.3 * H(3)) * (near ? 1 : T_(1, F.tWispSz)),
            tau: uT * SH.wisp,
            take: pick([4, 5, 6]),
            str: 1.6 + 0.4 * H(5),
            mode: 5,
            spread: 1.3 * F.tWispS,
            rr: 0.8 * F.tWispS,
            bright: br,
            grow: g0 * 1.2,
            lf: life * 1.1,
            veil: !near,
          }).late = 1;
      if (near && F.bFarN > 0) {
        //
        for (let k = 0; k < 2; k++) {
          const pa = path('under', 1 + k);
          for (let j = 0; j < 2; j++)
            add_(pa, {
              te: D * 0.5 * j,
              k: 1.3 - 0.3 * j,
              sz: sz * (0.9 + 0.3 * H(1)),
              tau: F.slipFar * F.bFarN * T * 0.6,
              take: pick(TS),
              spread: 0.5,
              str: st * 0.8,
              mode: 5,
              bright: 1.2,
              fade: 0.3,
              lf: life * 1.1,
            });
        }
      }
    } else if (open) {
      const T = (F.dTau / rate) * 0.75,
        o = { str: 1.8, grow: F.dGrow, fade: F.dFade, thin: F.dThin };
      const head = path('head', 0),
        st = F.dStr;
      if (heavy) {
        //
        roll(head, {
          ...o,
          te: 0.02,
          k: 1,
          sz: F.dHead,
          tau: T * F.dHeadT,
          n: F.dLobe,
          rr: 0.95,
          take: pick([0, 6, 7]),
          takes: [0, 6, 5],
        });
        const pb = path('out', 1);
        roll(pb, {
          ...o,
          te: D * 0.6,
          k: 0.85,
          sz: F.dHead * 0.7,
          tau: T * F.dHeadT * 0.6,
          n: 1,
          lf: life * 0.8,
          take: 5,
          takes: TS,
          mode: 6,
          str: o.str + 0.3,
        });
        for (let k = 0; k < F.dStrN; k++) {
          const pa = path('strand', 20 + k),
            u = (k + H(1)) / F.dStrN;
          add_(pa, {
            te: D * (0.5 + 3 * F.dSpan * u),
            k: mix(1.0, 0.65, u),
            sz: F.dHead * (0.85 + 0.25 * H(3)),
            tau: T * F.dStrT * mix(1.1, 0.75, u),
            take: pick(TW),
            str: st,
            mode: 6,
            spread: 0.4,
            rr: 0.3,
            bright: B,
            fade: o.fade,
            thin: o.thin,
            lf: life * mix(1.1, 0.9, u),
            grow: F.dGrow,
          });
        }
        //
        if (hero > 0.05 && F.hFringe > 0)
          add_(head, {
            te: 0.02,
            k: 1,
            sz: F.dHead * 1.35,
            tau: T * F.hFringe,
            take: pick(TS),
            str: 1.25,
            rr: 0,
            spread: 0,
            core: S.P[0],
            bright: B,
            fade: 0.35,
            grow: F.dGrow * 1.3,
            veil: true,
          }).hx = 1;
      } else {
        link(head, 2, {
          sz: 0.9,
          tau: T * 1.5 * F.dLight,
          span: D * 2,
          lf: life * 1.4,
          str: st + 0.3,
          mode: 6,
          takes: [4, 5, 6],
        });
      }
    } else if (surgeH) {
      //
      const pa = path('surge', 0),
        T = F.slipTau * F.sHead * (c.side > 0 ? 1 : 0.8);
      add_(pa, {
        te: 0,
        k: 1,
        sz: F.sHeadS,
        tau: T * 1.2,
        str: 1.15,
        take: pick(TB),
        mode: 7,
        spread: 0.2,
        rr: 0.2,
        bright: 1.35,
        grow: 1.0,
        fade: 0.45,
        lf: 1.05,
      });
      for (let j = 0; j < 3; j++)
        add_(pa, {
          te: 0.02 * j,
          k: 1 - 0.04 * j,
          sz: F.sHeadS * 0.62,
          tau: T * 1.0,
          str: 1.15,
          take: pick(TM),
          mode: 7,
          spread: 0.2,
          rr: 1.5,
          th: j * 2.1 + H(1) * 0.6,
          bright: 1.3,
          grow: 1.0,
          fade: 0.4,
          lf: 1.0,
        });
      add_(pa, {
        te: 0.08,
        k: 0.8,
        sz: F.sHeadS * 0.7,
        tau: T * 0.6,
        str: 1.5,
        take: pick(TS),
        mode: 5,
        spread: 0.4,
        rr: 0.5,
        bright: 1.1,
        grow: 0.8,
        fade: 0.4,
        lf: 0.9,
      });
    } else if (near) {
      const rk = (1 / Math.sqrt(rate)) * F.slipAmt * swellK(t0),
        sk = swellK(t0, F.sSize),
        NB = 1.25;
      for (let k = 0; k < 2; k++) {
        const rail = path('rail', k * 8);
        for (let j = 0; j < 4; j++)
          add_(rail, {
            te: (D * j) / 5 + k * 0.03,
            k: 1.1 - 0.17 * j,
            sz: (j ? 0.42 + 0.2 * H(1) : 0.66) * (k ? 0.85 : 1) * sk,
            tau: F.slipTau * (j ? 1.0 - 0.12 * j : 1.15) * rk,
            str: j ? 1.35 : 1.2,
            take: pick(TM),
            mode: 5,
            spread: 0.6,
            rr: 0.6,
            bright: 1.1,
            grow: 0.7,
            fade: 0.4,
            lf: j ? 1.0 : 1.3,
          });
      }
      for (let k = 0; k < 3; k++) {
        const pa = path('under', 1 + k);
        for (let j = 0; j < 3; j++)
          add_(pa, {
            k: 0.5 + 0.3 * j,
            sz: (0.85 + 0.4 * H(1)) * mix(1, sk, 0.6),
            tau: F.slipFar * (0.8 + 0.5 * H(2)) * F.slipAmt * swellK(t0, F.sAmt * 0.6),
            take: pick(TM),
            spread: 0.8,
            str: 1.25,
            bright: NB,
          }).cull = (k === 2 && j === 1) || (k === 1 && j === 2);
      }
      const cu = path('curl', 5);
      for (let j = 0; j < (R(11) < 0.7 ? 2 : 0); j++)
        add_(cu, {
          k: 0.6 + 0.4 * j,
          sz: 0.7 + 0.3 * H(1),
          tau: F.slipWisp * rk,
          take: pick(TS),
          mode: 3,
          str: 1.3,
          spread: 0.4,
          bright: NB,
          fade: 0.4,
        });
      //
      if (F.sHaze > 0) {
        const hz = (1 / Math.sqrt(rate)) * F.slipAmt * F.sHaze;
        add_(S.paths[0], {
          te: D * 0.5,
          k: 0.8,
          sz: 0.95 * F.sHazeS,
          tau: F.slipTau * 0.5 * hz,
          str: 1.5,
          take: pick(TS),
          mode: 5,
          spread: 0.5,
          rr: 0.4,
          bright: 1.1,
          grow: 0.9,
          fade: 0.35,
          lf: 1.3,
        }).haze = 1;
        add_(S.paths[2 + (b & 1)], {
          k: 0.8,
          sz: 1.5 * F.sHazeS,
          tau: F.slipFar * 0.45 * hz,
          take: pick(TS),
          spread: 0.6,
          str: 1.4,
          bright: NB,
          fade: 0.4,
          lf: 1.8,
        }).haze = 1;
      }
    } else {
      const head = path('head', 0),
        T = F.tau * 0.85 * (solid ? F.vTau * F.bTauV : mix(1, F.rTau, rev)),
        st = mix(solid ? F.vStr : F.gStr, F.rStr, rev),
        lo = solid ? F.vLoose : 0,
        ls = mix(1, 0.7, lo);
      if (heavy) {
        //
        const core = roll(head, {
          te: 0.02,
          k: 1,
          sz: F.gHead,
          tau: T * F.gHeadT,
          n: 4,
          fade: 0.55,
          thin: 0.8,
          str: st,
          rr: 1.05,
          grow: F.gGrow,
          takes: [0, 1, 6, 7],
        });
        if ((solid ? F.vHalo : F.gHalo) > 0)
          add_(head, {
            te: 0.02,
            k: 1,
            sz: F.gHead * 1.3,
            tau: T * (solid ? F.vHalo : F.gHalo),
            take: pick(TS),
            str: st + 0.2,
            rr: 0,
            spread: 0,
            core,
            bright: B,
            fade: 0.4,
            grow: F.gGrow,
            veil: true,
          });
        const pa = path('body', 1);
        roll(pa, {
          te: D * 0.3,
          k: 0.9,
          sz: F.gHead * 0.7,
          tau: T * F.gHeadT * 0.8,
          n: 2,
          fade: 0.5,
          thin: 0.7,
          lf: life * 0.9,
          str: st,
          grow: F.gGrow,
          takes: TM,
        });
        add_(pa, {
          te: D * 0.5,
          k: 0.95,
          sz: 1.4,
          tau: T * 1.3,
          take: TROLL,
          mode: 1,
          spread: 0.3,
          bright: B,
          str: 1.4,
        });
        link(head, 3, {
          sz: 1.1,
          tau: T * F.gLink,
          span: D * 2.5,
          k0: 0.6,
          k1: 1.2,
          lf: life * 1.05,
          str: 2.2 * ls,
          spread: 0.7 + lo,
          fade: 0.45,
        });
      } else {
        roll(head, {
          te: 0.02,
          k: 1,
          sz: mix(1.3, 1.6, rev) * (1 + lo * (R(15) - 0.5)),
          tau: T * 1.8 * F.gLight * mix(1, 0.8, rev) * (1 + lo * (R(16) - 0.5)),
          n: 1,
          fade: 0.45,
          str: st + 0.2,
          take: rev > 0.5 ? pick(TS) : pick(TM),
          takes: TS,
        });
        link(head, 2, {
          sz: 1.1,
          tau: T * F.gLink * F.gLight,
          span: D * 2.2,
          k0: 0.6,
          k1: 1.15,
          lf: life * 1.3,
          str: 2.2 * ls,
          spread: 0.7 + lo,
          fade: 0.45,
        });
      }
      const tl = path('trail', 6);
      //
      if (rev > 0.05)
        for (let j = 0; j < 2; j++)
          add_(j ? tl : head, {
            te: D * 0.8 * j,
            k: 1.1 - 0.2 * j,
            sz: F.rBodyS * (0.85 + 0.3 * H(1)),
            tau: T * F.rBody * rev * (heavy ? 1 : 0.85) * (1 - 0.15 * j),
            take: pick([6, 7, 6]),
            str: 1.9,
            mode: 5,
            spread: 0.6,
            bright: B,
            fade: 0.4,
            thin: 0.7,
            grow: 0.8,
            lf: Math.min(F.life * 0.85, lim),
            veil: true,
          });
      for (let j = 0; j < (rev > 0.5 ? 0 : heavy ? 2 : 1); j++)
        add_(tl, {
          te: D * (0.4 + 0.7 * j),
          k: 1.2 - 0.2 * j,
          sz: (heavy ? 1.3 : 1.15) * (0.9 + 0.2 * H(1) + lo * (H(1) - 0.5) * 0.8),
          tau: T * F.gTail * 1.3 * (heavy ? 1 : 0.8) * (1 - 0.15 * j) * (1 - 0.4 * lo),
          take: pick(lo > 0 ? [6, 7, 6] : [6, 7, 5]),
          str: 2.5 - lo,
          mode: 5,
          spread: 0.5 + 1.6 * lo,
          bright: B,
          fade: 0.45,
          thin: 0.75,
          lf: life * (1 - 0.3 * lo),
          veil: true,
        });
      if (solid && F.vSpill > 0) {
        const po = path('over', 12),
          V1 = T * F.vSpill;
        //
        if (heavy)
          roll(po, {
            te: 0.1,
            k: 1,
            sz: 1.2,
            tau: V1 * 1.4,
            n: 2,
            fade: 0.5,
            thin: 0.7,
            str: 1.9 - 0.8 * lo,
            mode: 6,
            grow: 0.6,
            take: pick(TM),
            takes: TS,
          });
        link(po, heavy ? 3 : 1, {
          sz: 1.1,
          tau: V1 * 1.5,
          span: D * 3,
          k0: 0.5,
          k1: 1.3,
          lf: po.lf * (heavy ? 1 : 1.5),
          str: 2.8 - 1.2 * lo,
          mode: 6,
          takes: lo > 0 ? [5, 6, 7] : [4, 5, 6],
          spread: 0.3 + 1.2 * lo,
          fade: 0.5,
        });
      }
      if (heavy) {
        const wr = path('wrap', 7);
        for (let j = 0; j < 2; j++)
          add_(wr, { sz: 0.7 + 0.3 * H(1), tau: T * 0.7 * F.wrap, take: j ? pick(TS) : pick(TB), str: 1.5, bright: B });
        if (!solid && edge < 9 && F.spill > 0 && t0 - lastSpill > 0.8) {
          lastSpill = t0;
          const ps = path('spill', 10);
          for (let j = 0; j < 3; j++)
            add_(ps, {
              k: 0.5 + 0.25 * j,
              sz: 0.9 + 0.3 * H(4),
              tau: T * 1.3 * F.spill,
              take: pick(TS),
              str: 2.2,
              spread: 0.6,
              wisp: true,
              bright: B,
              fade: 0.4,
              veil: true,
            });
        }
      }
    }
    //
    if (F.wK > 0 && !surgeH) {
      const src = S.P.filter(
        (p) =>
          !p.hd &&
          !p.late &&
          !p.cull &&
          !p.haze &&
          (!near || p.pa.kind === 'rail') &&
          p.pa.kind !== 'curl' &&
          p.pa.kind !== 'wrap' &&
          p.pa.kind !== 'spill',
      );
      const nS = Math.round(
          (near
            ? 3
            : open && burst
              ? Math.min(2, F.tStrandN)
              : burst
                ? mix(5, F.tStrandN, tm)
                : heavy
                  ? solid
                    ? 4
                    : 5
                  : solid
                    ? 1
                    : 2) * F.wN,
        ),
        T0_ = near ? F.wNear * (burst ? F.bWN : 1) : open ? F.wDeck : solid ? F.wVia : F.wGnd;
      for (let j = 0; j < nS && src.length; j++) {
        const b0 = src[(H(60) * src.length) | 0],
          h1 = H(61),
          h2 = H(62),
          h3 = H(63);
        const lf = Math.min(
          lim - (b0.tb - t0),
          b0.lf * (burst ? 1.0 : open ? F.wLife * 0.85 : F.wLife) * (burst ? 0.95 + 0.1 * h1 : 0.85 + 0.3 * h1),
        );
        if (lf < (burst ? 0.2 : 0.3)) {
          id++;
          continue;
        }
        const q = {
          ...b0,
          lf,
          strand: 0.05 + 0.9 * h2,
          core: null,
          wisp: false,
          veil: false,
          hx: 0,
          cull: false,
          haze: 0,
          ax0: null,
          sz: (near ? 0.55 : b0.core ? b0.core.sz : b0.sz) * (0.8 + 0.4 * h3),
          tau: T0_ * F.wK * (0.7 + 0.6 * H(64)) * (SH ? SH.strand : 1),
          st: F.wLen * (open ? 0.6 : 1) * T_(1, F.tStrandL) * (0.75 + 0.5 * H(65)),
          wd: F.wWid * (0.7 + 0.6 * H(66)),
          lift: (H(67) - (open ? 0.3 : near ? 0.1 : 0.35)) * F.wUp * (near ? 1.3 : open ? 0.7 : 1) * T_(1, F.tStrandU),
          tilt: (H(68) - 0.35) * (open ? 0.18 : 0.3) * (burst ? 0.5 : 1),
          lag: (H(69) - 0.2) * (burst ? 0.8 : 1.5),
          side_: (H(70) - 0.5) * 0.8,
          k: b0.k * (0.9 + 0.2 * H(71)),
        };
        id++;
        S.P.push(q);
        S.end = Math.max(S.end, q.tb + lf);
      }
    }
    return S;
  }
  //
  const headOf = (S, sa) => (S.near ? 1 - smooth(F.hHoldN, F.hEndN, sa) : 1 - S.tm * smooth(F.hHold, F.hEnd, sa));
  const decayOf = (S, p, a) => {
    const h = F['bHold' + S.burst] + (p.late ? mix(F.bLate, F.tWispH, S.tm) : 0),
      u = clamp((a - h) / Math.max(0.3, p.lf - h), 0, 1);
    const k =
        (S.burst === 'R' ? mix(2.4, F.bPowR, S.tm) : F['bPow' + S.burst]) * (p.late ? mix(0.6, F.tWispP, S.tm) : 1),
      z = Math.exp(-k),
      d = (Math.exp(-k * u) - z) / (1 - z);
    const sa = a + p.tb - S.t0,
      hk = headOf(S, sa),
      fl = S.near ? F.tFallN : mix(1, S.open ? F.tFallD : F.tFall, S.tm);
    const l = p.late
      ? smooth(0.25, 0.7, a)
      : (p.hd ? hk : mix(1, 1 + (S.near ? F.hPassN : F.hPass), 1 - hk)) *
        mix(1, fl, smooth(h, h + (S.near ? F.tFallTN : F.tFallT), a));
    return l * (S.near ? d : d * Math.min(1, Math.pow(radAt(p, h) / radAt(p, a), mix(1.6, F.tComp, S.tm))));
  };
  const inOf = (S, p) => (p.hd ? (S.near ? F.hInN : S.open ? F.hInD : F.hIn) : F['bIn' + S.burst]);
  const sample = (pa, a, o) => {
    const f = clamp(a / DT, 0, pa.n - 1.001),
      i = f | 0,
      u = f - i,
      j = i * 3,
      p = pa.pts;
    o[0] = p[j] + (p[j + 3] - p[j]) * u;
    o[1] = p[j + 1] + (p[j + 4] - p[j + 1]) * u;
    o[2] = p[j + 2] + (p[j + 5] - p[j + 2]) * u;
    return o;
  };
  const tmpA = [0, 0, 0],
    tmpB = [0, 0, 0];
  const radAt = (p, a) => p.sz * (0.12 + 0.75 * (1 - Math.exp(-a / 0.3)) + 0.4 * Math.sqrt(a) * p.grow);
  const floorOf = (S, p, z) =>
    p.pa.kind === 'over'
      ? Math.max(S.G(z), mix(S.top, S.top - 6, smooth(S.half - 0.3, S.half + 0.8, z)))
      : p.pa.kind === 'spill'
        ? S.G(z)
        : Math.max(S.G(z), -0.7);
  function parcelAt(S, p, a) {
    const q = sample(p.pa, a * p.k, tmpA),
      g = 1 - Math.exp(-a / 0.5);
    //
    if (S.burst) {
      const l = Math.max(0, a - 0.4),
        sh = (p.u ?? 0.35) - 0.35 + (p.core && p.hd ? 0 : p.off[0] * 0.6);
      q[0] -=
        (((S.near ? F.tDriftN : S.open ? F.tDriftD : F.tDrift) - (S.near ? F.tShearN : F.tShear) * sh) * S.tm * l * l) /
        (l + 0.4);
      if (!S.near && !S.open) q[1] -= F.tSink * S.tm * smooth(0.5, 1.4, a);
    }
    if (S.near) {
      const r =
          F !== F0
            ? radAt(p, a) *
              F.nSize *
              (p.pa.kind === 'rail' ? mix(0.6, 1, smooth(0.03, 0.35, a)) : 1) *
              (p.hd ? mix(F.hGrowN, 1, smooth(0.1, F.hGrowTN, a)) : 1)
            : radAt(p, a) * (p.pa.kind === 'rail' ? 1 + F.jOpen * (1 - smooth(0.05, 0.4, a)) : 1),
        rot = p.th + 3.5 * (1 - Math.exp(-a / 0.6)) + 0.4 * a + (p.mode === 7 ? (p.hd ? F.hRot : 2.5) * a : 0),
        rr = r * 0.55 * p.rr * g,
        sp = r * g * p.spread,
        yk = p.mode === 5 ? 0.5 : p.mode === 7 ? (p.hd ? F.hFlatN : 1.0) : 0.8;
      const x =
          q[0] +
          p.shift +
          (S.burst ? S.V * F.bKeepN * Math.max(0, a - 0.3) * smooth(0.3, 0.8, a) : 0) +
          p.off[0] * sp * 1.4 +
          Math.cos(rot) * rr * (p.mode === 7 ? 1.1 : 0.5),
        y = q[1] + (Math.sin(rot) * rr + p.off[1] * sp * 0.7) * yk,
        z = q[2] + (Math.cos(rot) * rr + p.off[2] * sp * 1.2) * 0.25;
      if (F !== F0)
        return {
          w: S.toW(
            x,
            p.pa.kind === 'rail'
              ? y +
                  F.nClimb *
                    (S.burst ? F.tClimb - F.tClimbL * smooth(F.tN0, F.tN1, a) : 1) *
                    (0.6 + 0.8 * (p.off[1] + 0.5)) *
                    smooth(0.08, 0.8, a)
              : y,
            z,
          ),
          r,
          y,
          z,
        };
      return {
        w: S.toW(x, p.pa.kind === 'rail' ? y + F.sLift * (1 - smooth(0.1, 0.6, a)) * smooth(0, 0.1, a) : y, z),
        r,
        y,
        z,
      };
    }
    const op = p.hd ? mix(mix(1, F.hGrow, S.tm), 1, smooth(0.05, F.hGrowT, a)) : 1,
      r = radAt(p, a) * op,
      R0 = p.core ? radAt(p.core, a) * op : r;
    const rot = p.th + 3.0 * (1 - Math.exp(-a / 0.6)) + 0.5 * a,
      rr = R0 * 0.4 * p.rr * g,
      sp = r * g * p.spread;
    const zk = S.open ? 0.8 : 1.0,
      yk =
        p.mode === 5
          ? 0.5 + (S.solid ? 0.5 * F.vLoose : 0)
          : S.open
            ? 0.65
            : mix(0.5 + (S.solid ? 0.3 * F.vLoose : 0), 0.7, S.rev);
    let x = q[0] + p.shift,
      y = q[1],
      z = q[2];
    const grounded = !S.open;
    if (S.open) {
      const fl = S.top + R0 * F.dFl;
      if (y < fl) y = mix(y, fl, smooth(0, 0.2, a));
    }
    if (grounded) {
      const fl =
        floorOf(S, p, z) +
        R0 *
          (p.mode === 1
            ? 0.65
            : mix(
                F.gFl + (S.solid ? 0.2 * F.vLoose : 0),
                S.burst ? mix(F.rFl, F.tFl, S.tm * smooth(0.4, 1.2, a)) : F.rFl,
                S.rev,
              ));
      if (y < fl) y = mix(y, fl, smooth(0, 0.15, a));
    }
    const cx = x,
      cy = y,
      cz = z;
    //
    x += p.off[0] * sp * 1.4 + Math.cos(rot) * rr * (p.core ? 1.1 + (S.open ? 0 : 0.3) : 0.5);
    y += (Math.sin(rot) * rr + p.off[1] * sp * 0.7) * yk;
    z += ((p.core ? p.off[2] * 1.2 : Math.cos(rot)) * rr + p.off[2] * sp * 1.2) * zk;
    if (p.pa.kind === 'over' && y < S.top + r * 0.2 && z < S.half + r * 0.5)
      z = mix(z, S.half + r * 0.5, smooth(S.top + r * 0.2, S.top - r * 0.3, y));
    if (grounded && p.core) {
      const fl = floorOf(S, p, z) + r * 0.2;
      if (y < fl) y = fl;
    }
    if (S.open) {
      const fl = S.top + r * F.dFl * 0.7;
      if (y < fl) y = mix(y, fl, smooth(0, 0.2, a));
    }
    return { w: S.toW(x, y, z), r, y, z, c: S.toW(cx, cy, cz), R0 };
  }
  //
  const emitters = [];
  const E = (o) =>
    emitters.push({
      rate: 20,
      life: 1.5,
      carry: 0.5,
      carryT: 0.25,
      spread: 0.3,
      tau: 0.6,
      r0: 0.05,
      grow: 0.3,
      takes: TB,
      str: 1.3,
      bright: 1.1,
      rib: 0.4,
      ribW: 1,
      ribTau: 3,
      rise: 0.3,
      seed: emitters.length * 17 + 3,
      ...o,
    });
  const hold = (f, d) => (t) => Math.max(f(t), f(t - d), f(t - d * 0.5), f(t - d * 1.5) * 0.6);
  const saf = anc('safety', [-8.47, 4.75, 0.15]),
    whi = anc('whistle', [-8.65, 4.61, 0.25]);
  //
  E({
    name: 'safety',
    p: [saf[0], saf[1] - 0.05, saf[2]],
    on: (t) => BREATHS.safety(t) * hush(t) * (tS !== null ? 1 - smooth(slipEnd - 1.0, slipEnd - 0.4, t) : 1),
    dir: [-0.5, 1, 0.3],
    H: F.sH,
    T: 0.15,
    rate: 44,
    life: 0.7,
    r0: 0.09,
    cone: 0.1,
    grow: 0.12,
    tau: 1.0 * F.safety,
    spread: 0.3,
    carry: 0.85,
    carryT: 0.5,
    rib: 0.4,
    ribTau: 5 * F.safety,
    ribW: 1.1,
    bright: 1.2,
    rise: 0.1,
    shade: 0.8,
  });
  //
  const wH0 = hold(BREATHS.whistle, F.wHold),
    wOn = (t) => wH0(t) * hush(t);
  E({
    name: 'whistle',
    p: whi,
    on: (t) => (t < tB ? wOn(t) : 0),
    dir: [-0.4, 1, 0.5],
    H: F.wH,
    T: 0.2,
    rate: 44,
    life: 0.5,
    r0: 0.06,
    cone: 0.08,
    grow: 0.14,
    tau: 0.9 * F.whistle,
    spread: 0.3,
    carry: 0.95,
    carryT: 1.5,
    rib: 0.35,
    ribTau: 4 * F.whistle,
    ribW: 1.0,
    bright: 1.5,
    rise: -0.1,
    shade: 0.5,
    str: 1.4,
    takes: TM,
  });
  E({
    name: 'whistle2',
    p: whi,
    on: (t) => (t >= tB && t < (CUT.hero?.[0] ?? 22.3) - 1 ? wOn(t) : 0),
    dir: [-0.35, 1, 0.6],
    H: F.wH2,
    T: 0.18,
    rate: 50,
    life: 0.4,
    r0: 0.06,
    cone: 0.08,
    grow: 0.12,
    tau: 1.0 * F.whistle,
    spread: 0.25,
    carry: 1.0,
    carryT: 3,
    rib: 0.3,
    ribTau: 6 * F.whistle,
    ribW: 1.2,
    bright: 1.6,
    rise: 0.2,
    shade: 0.5,
    str: 1.4,
    takes: TM,
  });
  for (const sd of [1, -1])
    E({
      name: 'inj' + sd,
      p: anc(sd > 0 ? 'injectorR' : 'injectorL', [-12.4, 1.1, sd * 1.15]),
      on: (t) => BREATHS.injector(t) * hush(t),
      dir: [-0.2, -1, sd * 0.5],
      H: 1.3,
      T: 0.15,
      rate: 16,
      life: 1.6,
      r0: 0.08,
      grow: 0.45,
      tau: 0.5 * F.inj,
      spread: 0.6,
      carry: 0.5,
      carryT: 0.3,
      rib: 0.2,
      ribTau: 3 * F.inj,
      ribW: 0.8,
      rise: 0.5,
      floor: 0.15,
      gnd: 0.05,
      takes: TM,
    });
  const aux = (t) => BREATHS.aux(t) * F.aux * (1 - win(t, q0 - 1.0, q1 + 0.4, 0.5, 0.5));
  //
  E({
    name: 'gen',
    p: anc('generator', [-11.3, 4.25, 0.35]),
    on: aux,
    dir: [-0.2, 1, 0.1],
    H: 0.6,
    T: 0.25,
    rate: 8,
    life: 0.8,
    r0: 0.04,
    grow: 0.2,
    tau: 0.3,
    spread: 0.3,
    carry: 0.4,
    rib: 0.2,
    ribTau: 1.0,
    ribW: 0.7,
    takes: TS,
    far: 60,
  });
  //
  const beat = (t, ph0) => {
    const f = (t * 1.6 + ph0 + 100) % 1;
    return smooth(0, 0.08, f) * (1 - smooth(0.25, 0.5, f));
  };
  E({
    name: 'compL',
    p: add(anc('compressor', [-10.6, 1.25, -1.3]), [0, 0.6, -0.15]),
    on: (t) => aux(t) * beat(t, 0.5),
    dir: [-0.3, 0.3, -1],
    H: 0.6,
    T: 0.2,
    rate: 16,
    life: 1.1,
    r0: 0.04,
    grow: 0.28,
    tau: 0.6,
    spread: 0.4,
    carry: 0.5,
    rib: 0,
    takes: TS,
    far: 50,
    rise: 0.4,
  });
  const openTab = new Float32Array(Math.ceil((T1 - T0) * 4) + 2);
  for (let i = 0; i < openTab.length; i++) {
    const t = T0 + i / 4;
    if (cocksAt(t) > 0 || cocksAt(t + 1) > 0 || cocksAt(t - 1) > 0) openTab[i] = site(sAt(t) - 4).open ? 1 : 0;
  }
  const openAt = (t) => {
    const f = clamp((t - T0) * 4, 0, openTab.length - 1.001),
      i = f | 0;
    return mix(openTab[i], openTab[i + 1], f - i);
  };
  //
  const pulse = {};
  for (const sd of [1, -1]) {
    const tb = new Float32Array(Math.ceil((T1 - T0) * 60) + 2);
    for (const S of strokes)
      if (S.c.side === sd && !S.near)
        for (let i = 0; i < 50; i++) {
          const j = Math.round((S.t0 - T0) * 60) + i;
          if (j >= 0 && j < tb.length)
            tb[j] = Math.max(
              tb[j],
              smooth(0, 0.04, i / 60) * Math.exp(-Math.max(0, i / 60 - 0.08) / 0.22) * Math.min(1.3, S.pw),
            );
        }
    pulse[sd] = (t) => tb[clamp(Math.round((t - T0) * 60), 0, tb.length - 1)];
  }
  const solidAt =
    asc && asc.solid !== false
      ? (t) => {
          const s = sAt(t) - 4;
          return smooth(asc.s0 - 1, asc.s0 + 1, s) * (1 - smooth(asc.s1 - 1, asc.s1 + 1, s));
        }
      : null;
  for (const c of [cocks[2], cocks[3]]) {
    const sd = c.side,
      pu = pulse[sd];
    const gOn = (t) =>
      (1 - openAt(t)) * (1 - slipAt(t)) * (CUT.reveal && t > CUT.reveal[0] - 1 ? 0 : cocksAt(t) * (0.15 + 0.8 * pu(t)));
    //
    if (solidAt)
      E({
        name: 'vjet' + sd,
        p: c.p,
        on: (t) => solidAt(t) * gOn(t),
        dir: [-1, 0.02, sd * 0.3],
        H: 2.4,
        T: 0.16,
        rate: 16,
        life: 0.65,
        r0: 0.1,
        cone: 0.12,
        grow: 0.18,
        tau: 0.5,
        spread: 0.5,
        carry: 0.6,
        carryT: 0.3,
        rib: 0.3,
        ribTau: F.bleed * 2.6,
        ribW: 1.2,
        takes: TM,
        rise: 0.3,
        str: 1.5,
        bright: 1.3,
        shade: 0.5,
        kick: true,
        gnd: -0.3,
      });
    E({
      name: 'gjet' + sd,
      p: c.p,
      on: solidAt ? (t) => (1 - solidAt(t)) * gOn(t) : gOn,
      dir: [-0.95, 0.04, sd * 0.35],
      H: 2.8,
      T: 0.18,
      rate: 20,
      life: 0.8,
      r0: 0.1,
      cone: 0.15,
      grow: 0.25,
      tau: 0.45 * F.gJet * F.rJet,
      spread: 0.5,
      carry: 0.6,
      carryT: 0.3,
      rib: 0.3,
      ribTau: F.bleed * 1.6,
      ribW: 1.2,
      takes: TM,
      rise: 0.4,
      str: 1.5,
      bright: 1.3,
      shade: 0.5,
      kick: true,
      gnd: -0.4,
    });
    E({
      name: 'dbleed' + sd,
      p: c.p,
      on: () => 0,
      dir: [-1, -0.02, sd * 0.3],
      H: 3.0,
      T: 0.16,
      rate: 16,
      life: 0.55,
      r0: 0.08,
      cone: 0.1,
      grow: 0.18,
      tau: 0.3 * F.dJet,
      spread: 0.45,
      carry: 0.5,
      carryT: 0.3,
      rib: 0.3,
      ribTau: F.bleed * 2.2 * F.dJet,
      ribW: 1.0,
      takes: TM,
      rise: 0.05,
      dk: true,
      str: 1.6,
      bright: 1.3,
      shade: 0.4,
    });
    E({
      name: 'bleed' + sd,
      p: c.p,
      on: (t) =>
        (tS !== null && t > tS - 1.6 ? 0 : 1) *
        (1 - openAt(t)) *
        slipAt(t) *
        cocksAt(t) *
        (0.8 + 0.2 * Math.sin(t * 13 + c.k)) *
        F.slipBleed *
        mix(F.sJet + 0.2, 1.5, swellAt(t)),
      dir: [-1, 0.02, sd * 0.2],
      H: 2.4,
      T: 0.16,
      rate: 18,
      life: 0.55,
      r0: 0.07,
      grow: 0.28,
      tau: 0.36,
      spread: 0.45,
      carry: 0.55,
      carryT: 0.25,
      rib: 0.28,
      ribTau: F.bleed * 2.6,
      ribW: 0.8,
      takes: TM,
      rise: 0.3,
      str: 1.35,
      bright: 1.25,
      shade: 0.3,
      classic: true,
    });
  }
  //
  for (const c of [cocks[0], cocks[1]])
    E({
      name: 'bleedF' + c.side,
      p: c.p,
      on: (t) =>
        (tS !== null && t > tS - 1.6 ? 0 : 1) *
        (1 - openAt(t)) *
        slipAt(t) *
        cocksAt(t) *
        F.slipBleed *
        mix(0.7, 1.1, swellAt(t)),
      dir: [-1, 0.02, c.side * 0.15],
      H: 2.6,
      T: 0.16,
      rate: 16,
      life: 0.4,
      r0: 0.06,
      grow: 0.24,
      tau: 0.16,
      spread: 0.35,
      carry: 0.55,
      carryT: 0.25,
      rib: 0.28,
      ribTau: F.bleed * 2.0,
      ribW: 0.85,
      takes: TM,
      rise: 0.3,
      str: 1.5,
      bright: 1.2,
      shade: 0.3,
      classic: true,
      front: true,
    });
  //
  {
    const nb = strokes.filter((S) => S.burst === 'N' && S.c.side > 0).map((S) => S.t0),
      tN = tS !== null ? tS - 1.3 : 1e9;
    const env = (t) => {
      let v = 0;
      for (const b of nb) {
        const d = t - b + 0.1;
        if (d > 0 && d < F.bUpN + F.bDurN * 0.4 + F.bDnN)
          v = Math.max(
            v,
            smooth(0, F.bUpN, d) * (1 - smooth(F.bUpN + F.bDurN * 0.4, F.bUpN + F.bDurN * 0.4 + F.bDnN, d)),
          );
      }
      return v;
    };
    if (nb.length)
      for (const c of [cocks[2], cocks[3]])
        E({
          name: 'bleedB' + c.side,
          p: c.p,
          on: (t) => (t < tN - 0.6 || t > slipEnd ? 0 : F.bResN + F.bFeedN * env(t)),
          dir: [-1, 0.02, c.side * 0.2],
          H: 2.4 * F.jFeedL,
          T: 0.16,
          rate: 24,
          life: 0.5 * F.jFeedT,
          r0: 0.07,
          grow: 0.26,
          tau: 0.36 * F.bFeedT,
          spread: 0.4,
          carry: 0.55,
          carryT: 0.25,
          rib: F.jRib,
          ribTau: F.bleed * 2.6 * F.jFeedK,
          feed: 1,
          ribW: 0.8,
          takes: TM,
          rise: 0.3,
          str: F.jFeedS,
          bright: 1.25,
          shade: 0.3,
          classic: true,
          only: true,
        });
  }
  for (const e of emitters) if (/^(vjet|gjet|dbleed|bleed)/.test(e.name)) e.cj = true;
  for (const e of emitters) {
    e.dir = norm(e.dir);
    e.lo = 1e9;
    e.hi = -1e9;
    for (let t = T0; t < T1; t += 0.05)
      if (e.on(t) > 0.01) {
        e.lo = Math.min(e.lo, t - 0.1);
        e.hi = Math.max(e.hi, t + 0.1);
      }
  }
  function emitAt(e, te, a, j) {
    const o = at(te, e.p),
      X = axis(te, 0),
      Y = axis(te, 1),
      Z = axis(te, 2),
      V = speedAt(te);
    const s = e.H * (j ? j.k : 1) * (1 - Math.exp(-a / e.T)),
      c = V * e.carry * e.carryT * (1 - Math.exp(-a / e.carryT));
    const wd = wind(te),
      w = [0, 0, 0];
    const r = e.cone
      ? e.r0 + (e.cone * (s + V * (1 - e.carry * 0.5) * a) + e.grow * Math.sqrt(a)) * (j ? j.sz : 1)
      : e.r0 + e.grow * ((0.5 * s) / Math.max(e.H, 0.5) + Math.sqrt(a)) * (j ? j.sz : 1);
    const sp = j ? e.spread * r : 0;
    for (let k = 0; k < 3; k++)
      w[k] =
        o[k] +
        (X[k] * e.dir[0] + Y[k] * e.dir[1] + Z[k] * e.dir[2]) * s +
        X[k] * c +
        wd[k] * a * F.wind +
        (j ? j.o[k] * sp : 0);
    w[1] += e.rise * a;
    if (e.floor !== undefined) {
      const fl = o[1] - e.p[1] + e.floor + r * 0.4;
      if (w[1] < fl) {
        const d = fl - w[1];
        w[1] = fl;
        const sd = Math.sign(e.p[2]);
        w[0] += Z[0] * d * sd;
        w[2] += Z[2] * d * sd;
      }
    }
    return { w, r };
  }
  const drawRibbon = (pts, cam, ribbon, vel, seed, o2) => {
    const N = pts.length - 1;
    pts.forEach((p, i) => {
      const c = cross(norm(sub(pts[Math.min(N, i + 1)].w, pts[Math.max(0, i - 1)].w)), norm(sub(cam, p.w)));
      p.s = norm(c);
      p.tau *= smooth(0.1, 0.4, len(c));
    });
    for (let i = 0; i < N; i++) ribbon(pts[i], pts[i + 1], vel, seed, o2);
  };
  const axles = (tr.vehicles?.[0]?.axles || []).filter((a) => a.driven);
  const wx0 = axles.length ? -Math.max(...axles.map((a) => a.station + a.radius)) : -11.1,
    wx1 = axles.length ? -Math.min(...axles.map((a) => a.station - a.radius)) : -4.6,
    wR = axles[0]?.radius || 0.75;
  const o2 = {};
  const frames = [tB - 10, tB + 4].map((t) => {
    const a = flat(axis(t, 0));
    return { a, b: [-a[2], 0, a[0]], o: dot(at(t, [0, 0, 0]), a), v: 0.8 };
  });
  const FL = F;
  //
  const drift = new Float32Array(NP);
  for (let i = 1; i < NP; i++) drift[i] = drift[i - 1] + (spd[i] * 0.85 + 1.5) / HZ;
  //
  const inView = (t) => tS !== null && t >= tS - 1.3 && t < (CUT.reveal?.[0] ?? tS + 1.7);
  const viewF = () => ({
    ...F0,
    sBreath: F0.nBreath,
    sBreathS: F0.nBreathS,
    sFill: F0.nFill,
    sJet: F0.nJet,
    sRise: F0.nRise,
    slipClear: F0.nClear,
    jNearT: F0.nJetT,
    jNear: 0.6,
    sYoung: 0,
    sLift: 0,
    sRound: F0.nRound,
  });
  return {
    strokes,
    emitters,
    at,
    frame(t) {
      const F = frames[t > tB ? 1 : 0];
      return {
        capK: CUT.reveal && t >= CUT.reveal[0] ? 1 : 0,
        view: inView(t) ? 1 : 0,
        strand: {
          x: cocks[2].p[0],
          z: 1.3,
          via: solidAt && (!CUT.reveal || t < CUT.reveal[0]) ? solidAt(t) : 0,
          drift: drift[ci(t) | 0] + ((spd[ci(t) | 0] * 0.85 + 1.5) * (ci(t) % 1)) / HZ,
        },
        a: F.a,
        b: F.b,
        oa: F.o + F.v * t,
        ob: 0.25 * t,
        deck: smooth(tB - 0.3, tB + 0.5, t),
        o: at(t, [0, 0, 0]),
        x: axis(t, 0),
        z: axis(t, 2),
        w0: wx0,
        w1: wx1,
        w2: FLOW.slipMid,
        guard: guardAt(t) * mix(1, 0.6, swellAt(t - 0.2)),
        classic: guardAt(t),
        swell: swellAt(t - 0.25),
        below: FL.hBelow * smooth(tB - 0.3, tB + 0.5, t),
        top: W.deckTop || 0,
        ease: CUT.reveal
          ? FL.rEase * win(t, CUT.reveal[0] - 0.5, PLACED.length ? 18.5 : CUT.reveal[1] + 1.5, 0.5, 1)
          : 0,
        easeV: solidAt ? FL.vEase * solidAt(t) : 0,
      };
    },
    emit(t, cam, emit0, ribbon0, pxa = 0.001) {
      const vw = inView(t);
      F = vw ? viewF() : F0;
      const hk = hush(t);
      if (hk <= 0.001) return;
      const emit = hk >= 1 ? emit0 : (p, r, ax, hl, tau, ...rest) => emit0(p, r, ax, hl, tau * hk, ...rest);
      const ribbon =
        hk >= 1 ? ribbon0 : (a, b, ...rest) => ribbon0({ ...a, tau: a.tau * hk }, { ...b, tau: b.tau * hk }, ...rest);
      const P0 = at(t, [0, 0, 0]),
        TX = axis(t, 0),
        TZ = axis(t, 2);
      const loc = (w) => {
        const d = sub(w, P0);
        return [dot(d, TX), d[1], dot(d, TZ)];
      };
      const C = loc(cam),
        sd = Math.sign(C[2]) || 1,
        zp = sd * 1.0,
        camD = len(sub(cam, P0));
      const farK = smooth(4, 10, Math.abs(C[2])) * (1 - smooth(0.0, 0.25, C[1] / camD));
      //
      //
      const sideK =
        F.dSide *
        smooth(25, 45, camD) *
        (1 - smooth(0.3, 0.5, C[1] / camD)) *
        (1 - smooth(0.3, 0.5, (C[0] + 10) / camD)) *
        smooth(-0.4, -0.22, (C[0] + 10) / camD);
      const distK = F.dDist * smooth(30, 80, camD);
      //
      const guard = (w, r) => {
        const l = loc(w),
          dz = l[2] - C[2],
          u = (zp - C[2]) / dz;
        if ((l[2] - zp) * sd < 0 || Math.abs(dz) < 0.1 || !(u >= 1)) return 1;
        const hx = C[0] + (l[0] - C[0]) * u,
          hy = C[1] + (l[1] - C[1]) * u,
          e = r * 0.6 * u;
        return (
          1 -
          F.clear *
            smooth(wx0 - 1 - e, wx0 + 0.5, hx) *
            smooth(wx1 + 0.5 + e, wx1 - 0.5, hx) *
            smooth(0.35 - e, 0.8, hy) *
            smooth(2 * wR + 1.2 + e, 2 * wR + 0.3, hy)
        );
      };
      //
      const sepK = F.dSep * smooth(35, 50, camD) * (1 - smooth(110, 170, camD));
      const gK = guardAt(t),
        outK = smooth(10, 15, camD),
        closeK = 1 - smooth(28, 45, camD);
      for (const S of strokes) {
        if (t < S.t0) break;
        if (t >= S.end) continue;
        let vk = S.hid ? outK : !S.near && !S.open ? mix(1, outK, gK) : 1;
        if (vk <= 0.01) continue;
        //
        if (vw && S.burst !== 'N') continue;
        if (!vw && S.burst === 'N') continue;
        if (S.burst) vk *= S.kD;
        if (S.burst)
          vk *=
            S.c.side === sd ? 1 : 1 - (1 - (S.near ? 0.3 : S.open ? 0.4 : F.bFarR)) * smooth(1.5, 3, Math.abs(C[2]));
        if (vk <= 0.01) continue;
        const hv = S.hero * closeK;
        const sa = t - S.t0,
          jb = S.burst && !S.near,
          jm = jb ? S.tm * (S.open ? F.jD : 1) : 0,
          JL = (S.open ? 0.26 : S.near ? (vw ? 0.22 : 0.26) : 0.3) * (jb ? mix(1, F.jLen, jm) : 1);
        if (
          sa < S.D + JL + (S.near || S.burst ? 0.45 + (jb ? F.jHold * jm : 0) : 0) &&
          !(S.burst && F['bJet' + S.burst] <= 0)
        ) {
          const pa = S.paths[0],
            pts = [],
            RN = 12,
            vel = mul(TX, S.V);
          const force = jb
            ? (te) =>
                te < 0
                  ? 0
                  : vk *
                    F['bJet' + S.burst] *
                    smooth(0, F['bJ' + S.burst], te) *
                    (1 -
                      smooth(
                        Math.max(S.D * 0.6, F['bJ' + S.burst]) + F.jHold * jm,
                        Math.max(S.D, F['bJ' + S.burst]) + F.jHold * jm + 0.25,
                        te,
                      ))
            : S.burst
              ? (te) =>
                  te < 0
                    ? 0
                    : vk *
                      F['bJet' + S.burst] *
                      smooth(0, F['bJ' + S.burst], te) *
                      (1 -
                        smooth(
                          Math.max(S.D * 0.6, F['bJ' + S.burst]),
                          Math.max(S.D, F['bJ' + S.burst]) + (S.near ? 0.4 : 0.25),
                          te,
                        ))
              : vw && S.near
                ? (te) => (te < 0 ? 0 : vk * smooth(0, 0.08, te) * (1 - smooth(S.D * 0.45, S.D + 0.1, te)))
                : (te) =>
                    te < (S.near ? -0.04 : 0)
                      ? 0
                      : vk *
                        smooth(S.near ? -0.04 : 0, S.near ? 0.08 : 0.07, te) *
                        (1 - (S.near ? smooth(S.D * 0.4, S.D + 0.3, te) : smooth(S.D * 0.5, S.D + 0.08, te)));
          const src = at(t, S.c.p),
            w1 = S.toW(0, S.y0, S.lat0);
          for (let i = 0; i <= RN; i++) {
            const u = i / RN,
              a = JL * u * (0.5 + 0.5 * u),
              q = sample(pa, a, tmpB),
              k = force(sa - a);
            const w0 = S.toW(q[0], q[1], q[2]);
            const w = [
              src[0] + w0[0] - w1[0] - S.X[0] * S.V * a,
              src[1] + w0[1] - w1[1] + (S.open || S.near ? 0 : 0.25 * u),
              src[2] + w0[2] - w1[2] - S.X[2] * S.V * a,
            ];
            const dist = len(sub(w, src));
            //
            const tw = t - a,
              wv = F.jWave * dist * u * (S.near ? 0.5 * F.jNear : jb ? F.jRag : 1),
              wy = (Math.sin(tw * 9 + S.c.side) * 0.06 + Math.sin(tw * 17 + S.c.side * 3) * 0.025) * wv,
              wz = Math.sin(tw * 7 + S.c.side * 2) * 0.05 * wv;
            w[1] += wy * (vw && S.near ? 0.6 : 1) + (S.near ? 0.05 * dist * u * F.jWave * F.jNear : 0);
            w[0] += S.Z[0] * wz;
            w[2] += S.Z[2] * wz;
            if (S.near) {
              //
              const te = t - a,
                sg = mix(F.sJet, 1.25, swellAt(te)),
                cl = 1 + (0.25 * Math.sin(te * 27 + S.seed * 7) + 0.15 * Math.sin(te * 41)) * (0.4 + 0.6 * u);
              w[1] += Math.sin(te * 19 + S.seed * 5) * 0.07 * u;
              if (vw) {
                const bk2 =
                  (Math.sin(te * 14 + S.c.side) * 0.6 + Math.sin(te * 21 + 1.3) * 0.4) * smooth(0.1, 0.6, u) * 0.6;
                pts.push({
                  u,
                  w,
                  f: te * 8,
                  wd:
                    (0.03 + 0.12 * dist * 1.3) *
                    (S.burst ? 1.0 : 0.6 + 0.5 * k) *
                    (0.75 + 0.3 * sg) *
                    cl *
                    (1 + 0.3 * bk2),
                  tau:
                    F.jet *
                    F.jNearT *
                    (S.c.side === sd ? 1 : 1 - 0.25 * smooth(1.5, 3, Math.abs(C[2]))) *
                    k *
                    0.6 *
                    sg *
                    cl *
                    (1 + 0.35 * bk2) *
                    (1 - smooth(0.1, 0.95, u)) *
                    (0.6 + 0.4 * S.pw),
                });
                continue;
              }
              const bk2 =
                (Math.sin(te * 14 + S.c.side) * 0.6 + Math.sin(te * 21 + 1.3) * 0.4) *
                smooth(0.03, 0.4, u) *
                F.jRag *
                F.jNear;
              pts.push({
                u,
                w,
                f: te * 8,
                wd:
                  (0.045 + F.jFlare * Math.sqrt(dist) + 0.1 * dist * mix(1, F.jWide, 0.75 * F.jNear)) *
                  (0.6 + 0.5 * k) *
                  (0.75 + 0.3 * sg) *
                  cl *
                  (1 + 0.3 * bk2),
                tau:
                  F.jet *
                  F.jTau *
                  F.jNearT *
                  (S.c.side === sd ? 1 : 1 - F.jFar * smooth(1.5, 3, Math.abs(C[2]))) *
                  k *
                  0.6 *
                  sg *
                  cl *
                  (1 + 0.3 * bk2) *
                  (1 - 0.8 * smooth(0.3, 1.0, u)) *
                  (0.6 + 0.4 * S.pw),
              });
              continue;
            }
            const bk2 =
              (Math.sin(tw * 12 + S.c.side) * 0.6 + Math.sin(tw * 19 + 1.3) * 0.4) *
              smooth(0.03, 0.4, u) *
              F.jRag *
              (jb ? F.jRag : 1);
            pts.push({
              u,
              w,
              f: (t - a) * 8,
              wd:
                (0.05 + F.jFlare * 0.8 * Math.sqrt(dist) + 0.13 * dist * F.jWide * (jb ? mix(1, F.jTight, jm) : 1)) *
                (S.open ? 1.5 : 1.2) *
                (0.6 + 0.5 * k) *
                (1 + 0.3 * bk2),
              tau:
                F.jet *
                F.jTau *
                1.3 *
                (1 + 0.45 * bk2) *
                k *
                (S.burst ? (S.open ? 0.8 : 1.0) : S.open ? 0.7 * F.dJet : S.solid ? 0.8 : mix(1, 0.6, S.rev)) *
                (1 - smooth(jb ? mix(0.15, F.jFade, jm) : 0.15, jb ? mix(0.9, 1.0, jm) : 0.9, u)) *
                (0.6 + 0.4 * S.pw),
            });
          }
          drawRibbon(
            pts,
            cam,
            ribbon,
            vel,
            S.seed,
            S.near
              ? { bright: 1.25, classic: true, turb: 1, rag: vw ? 0.6 : F.jRag * F.jNear }
              : {
                  bright: 1.35,
                  gy: S.open ? -1e5 : S.by - 0.4,
                  deck: S.open,
                  rag: F.jRag,
                  sharp: jb ? F.jSharp * jm : 0,
                  bias: jb && !S.open ? F.jBias : 0.2,
                },
          );
        }
        //
        const PL = 0.5,
          PK =
            S.near || S.burst ? 0 : F.jPuff * (S.heavy ? 1 : 0.6) * mix(1, 0.55, S.rev) * (S.open ? 0.6 * F.dJet : 1);
        if (PK > 0 && sa < S.D + PL && camD < 70) {
          const pa = S.paths[0],
            src = at(t, S.c.p),
            w1 = S.toW(0, S.y0, S.lat0),
            vel = mul(TX, S.V),
            back = mul(S.X, -1),
            NP2 = S.open ? 5 : S.solid ? 3 : 4,
            far2 = 1 - smooth(50, 70, camD);
          o2.gy = S.open ? -1e5 : src[1] - S.y0 - 0.5;
          o2.gf = 0.5;
          o2.bright = F.bright * (S.open ? 1.1 : 1 + F.rBright * S.rev);
          o2.soft = 1;
          o2.glow = 1;
          o2.shade = 0.5;
          o2.lod = 0.6;
          o2.seed = S.seed;
          o2.soften = 0.8;
          o2.trans = 0.1;
          o2.field = 0;
          o2.ctr = null;
          o2.deck = S.open;
          o2.side = 0;
          o2.guard = 0;
          o2.classic = false;
          o2.veil = 0;
          for (let i = 0; i < NP2; i++) {
            const h = (k) => hash(i + 700, ((S.seed * 9000) | 0) + k),
              te = (S.D * 0.8 * (i + h(0))) / NP2,
              a = sa - te;
            if (a <= 0 || a >= PL) continue;
            const u = a / PL;
            o2.out = smooth(0.12, 0.4, u) * (1 - smooth(0.55, 1, u)) * far2 * vk * (1 - (0.6 * i) / NP2);
            if (o2.out < 0.01) continue;
            const q = sample(pa, a * (0.85 + 0.25 * h(1)), tmpB),
              w0 = S.toW(q[0], q[1], q[2]);
            const dx = w0[0] - w1[0] - S.X[0] * S.V * a,
              dy = w0[1] - w1[1],
              dz = w0[2] - w1[2] - S.X[2] * S.V * a,
              dist = Math.hypot(dx, dy, dz);
            const r = (0.15 + 0.22 * dist) * (0.8 + 0.4 * h(2)),
              oy = (h(3) - (S.open ? 0.4 : 0.4)) * r * (S.open ? 0.6 : 0.9),
              oz = (h(4) - 0.5) * r * 0.8;
            const w = [
              src[0] + dx + S.Z[0] * oz,
              src[1] + dy + oy + (S.open ? 0 : 0.25 * u),
              src[2] + dz + S.Z[2] * oz,
            ];
            o2.spin = (h(5) - 0.5) * (0.4 + u) + (h(6) - 0.5) * a * 3;
            o2.flip = h(7) < 0.5 ? -1 : 1;
            emit(w, r, back, r * mix(1.6, 1.2, u), PK, TM[(h(9) * 4) | 0], 0.2 + 0.5 * u, 0.05 + 0.25 * u, vel, o2);
          }
        }
        const mc = S.mass && t > S.mass.tb ? parcelAt(S, S.mass, t - S.mass.tb) : null;
        for (const p of S.P) {
          const a = t - p.tb;
          if (a <= 0 || a >= p.lf || (p.hx && hv < 0.02)) continue;
          const lf = a / p.lf;
          if (p.strand) {
            let e =
              vk *
              (S.burst
                ? smooth(0.05, 0.4, a) * decayOf(S, p, a)
                : (S.near ? smooth(0.05, 0.25, lf) : smooth(0.1, 0.35, lf)) *
                  (1 - smooth(S.open ? 0.45 : S.solid ? 0.35 : 0.55, 1, lf)));
            if (e < 0.005) continue;
            const kind = p.pa.kind;
            if (S.near && !S.burst && kind === 'rail' && S.c.side !== sd) e *= 1 - smooth(1.5, 3, Math.abs(C[2]));
            if (S.open && !S.burst && S.c.side !== sd) e *= mix(1, F.dFar, farK) * 0.7;
            if (e < 0.005) continue;
            const q = parcelAt(S, p, a),
              r = q.r,
              g = S.burst ? smooth(0.1, 0.9, a) : smooth(0.1, 0.8, lf);
            const w = mad(mad(q.w, S.X, -p.lag * r * g), S.Z, p.side_ * r * (S.near ? 0.3 : 1) * g);
            w[1] += p.lift * r * g + (S.open ? 0.15 * r : 0);
            if (!S.burst) e *= S.kD;
            if (S.near && kind === 'under') {
              const l = loc(w);
              e *= 1 - (1 - F.slipVeil) * smooth(-0.8, 0.4, l[2] * sd) * smooth(1.5, 3, Math.abs(C[2]));
              if (e < 0.005) continue;
            }
            if (S.open && !S.burst) e *= 0.6 + 0.4 * smooth(cocks[2].p[0] - 0.5, cocks[2].p[0] - F.dIn, loc(w)[0]);
            if (!S.near) e *= mix(1, guard(w, r), 0.7);
            if (hv > 0 && !S.burst)
              e *= mix(1, (p.lt ? F.hLight : 1) * (1 - smooth(F.hLife * 0.7, F.hLife + 0.1, lf)), hv);
            if (S.open) e *= mix(1, 0.6, sideK * S.deep) * mix(1, 0.8, sepK * S.deep);
            if (e < 0.005) continue;
            const q2 = parcelAt(S, p, a + 0.04),
              vel = mul(sub(q2.w, q.w), 25);
            const ax = norm([-S.X[0], p.tilt * (0.5 + g), -S.X[2]]),
              hw = r * p.wd * (0.8 + 0.4 * g);
            o2.strand = p.strand;
            o2.classic = S.near;
            o2.spin = 0;
            o2.flip = 1;
            o2.ctr = null;
            o2.deck = S.open;
            o2.side = 0;
            o2.guard = S.near ? 0.3 : 0;
            o2.veil = 0;
            o2.gy = S.open ? -1e5 : S.near ? S.by + F.sGy : S.by + floorOf(S, p, q.z) - 0.15;
            o2.gf = S.near ? F.sGf : Math.max(0.25, r * 0.6);
            o2.bright =
              (S.near
                ? 1.2
                : F.bright *
                  (S.open ? 1.1 : 1 + F.rBright * S.rev) *
                  (S.burst ? mix(1, F.tB, S.tm * smooth(F.t0, F.t1, a)) : 1)) * S.kB;
            o2.soft = kind === 'under' ? 0.25 : 1;
            o2.glow = 1;
            o2.shade = S.near ? 0.5 : 0.8;
            o2.lod = 0;
            o2.seed = 0;
            o2.soften = 0;
            o2.trans = S.near ? 0 : 0.1;
            o2.field = 0;
            o2.out = S.near ? 1 : e;
            emit(w, hw, ax, r * p.st * (0.6 + 0.5 * g), S.near ? p.tau * e : p.tau, 6, lf, F.wFine, vel, o2);
            o2.strand = 0;
            continue;
          }
          let tau = S.burst
            ? vk * p.tau * smooth(0.0, inOf(S, p), a) * (S.near ? decayOf(S, p, a) : 1)
            : vk *
              p.tau *
              smooth(0.0, 0.06, a) *
              (S.solid ? 1 : 1 - smooth(p.fade, 1, lf)) *
              mix(1, p.thin, smooth(0.1, 0.8, lf));
          if (p.wisp) tau *= smooth(0.1, 0.35, lf);
          if (tau < (S.near && S.burst ? 0.002 : 0.01)) continue;
          const q = parcelAt(S, p, a),
            q2 = parcelAt(S, p, a + 0.04),
            vel = mul(sub(q2.w, q.w), 25);
          const kind = p.pa.kind;
          if (S.near) {
            const l = loc(q.w);
            if (kind === 'rail' && !p.haze) tau *= 1 + F.sYoung * (1 - smooth(0.1, 0.4, a));
            if (vw)
              tau *=
                (kind === 'surge'
                  ? F.nHead
                  : kind === 'under'
                    ? F.nFar
                    : kind === 'rail'
                      ? F.nTau * mix(0.5, 1, smooth(0.02, S.burst ? 0.3 : 0.2, a))
                      : 1) * (p.haze ? F.nHaze : 1);
            if (kind === 'rail')
              tau *= mix(1, 1 - (F.slipClear * (1 - guard(q.w, q.r))) / F.clear, smooth(0.1, 0.4, a));
            if (kind === 'surge')
              tau *=
                smooth(0.02, F.sIn, a) *
                mix(1, 1 - (F.sHC * F.slipClear * (1 - guard(q.w, q.r))) / F.clear, smooth(0.15, 0.6, a)) *
                (S.c.side === sd ? 1 : 1 - smooth(1.5, 3, Math.abs(C[2])));
            //
            //
            if (kind === 'under' && !S.burst) tau *= p.cull ? 1 - F.sCull : 1 + (2 * F.sCull) / 7;
            if (kind === 'under') {
              tau *= smooth(0.08, 0.3, a);
              tau *= 1 - (1 - F.slipVeil) * smooth(-0.8, 0.4, l[2] * sd) * smooth(1.5, 3, Math.abs(C[2]));
            }
            if (p.haze) {
              const sw = swellAt(t - Math.max(0, cocks[2].p[0] - l[0]) * F.sTravel);
              tau *=
                smooth(0.1, 0.4, a) *
                mix(1 + F.sHazeT, 1 - F.sHazeT, sw) *
                (S.c.side === sd ? 1 : 1 - smooth(1.5, 3, Math.abs(C[2])));
            } else if (kind === 'curl') tau *= smooth(0.1, 0.4, a);
            else if (kind !== 'surge') {
              //
              const sw = swellAt(t - Math.max(0, cocks[2].p[0] - l[0]) * F.sTravel),
                wk = (kind === 'under' ? F.sFar : 1) * (1 - F.sDamp * smooth(wx0 + 2.5, wx0 - 1, l[0]));
              tau *= mix(1 - F.sBreath * wk + F.sFill * wk, 1 + F.sBreath * wk, sw);
              q.r *= mix(1 - F.sBreathS * wk, 1 + F.sBreathS * wk, sw);
              q.w[1] += F.sRise * (sw - 0.4) * (kind === 'under' ? 1.4 : 0.6) * smooth(0.1, 0.5, a);
              q.b = mix(1 - F.sBright, 1 + F.sBright * 0.6, sw);
            }
          } else {
            tau *= mix(1, guard(q.w, q.r), (S.open ? 0.8 : 1) * smooth(0.05, 0.3, a));
            //
            q.ik = 1;
            if (S.open) {
              const bk = smooth(cocks[2].p[0] - 0.5, cocks[2].p[0] - F.dIn, loc(q.w)[0]);
              q.ik = F.dInK + (1 - F.dInK) * bk;
              q.r *= mix(1, q.ik, 0.6);
            }
            if (S.rev > 0) {
              const bk = smooth(cocks[2].p[0] - 0.5, cocks[2].p[0] - F.rIn, loc(q.w)[0]);
              tau *= mix(1, F.rInK + (1 - F.rInK) * bk, S.rev);
              q.r *= mix(1, F.rInK + (1 - F.rInK) * bk, S.rev);
            }
            //
            if (S.burst === 'R' && F.jNeck > 0)
              q.r *= mix(1 - F.jNeck * S.tm, 1, smooth(cocks[2].p[0], cocks[2].p[0] - F.jNeckL, loc(q.w)[0]));
          }
          //
          if (S.open && !S.burst && S.c.side !== sd) tau *= mix(1, F.dFar, farK);
          const sk = sideK * S.deep,
            dk2 = distK * (1 - 0.7 * sk);
          if (S.open && sepK > 0 && !p.core) tau *= mix(1, p.lt ? F.dSepL : 0.7, sepK * S.deep);
          if (hv > 0 && !S.burst) {
            //
            const g2 = smooth(0.05, 0.6, a) * hv,
              dy =
                F.hUp * g2 +
                F.hRoll *
                  (kind === 'drift' ? 0.3 : 1) *
                  smooth(-0.3, -2.2, p.pa.pts[Math.min(p.pa.n - 1, 20) * 3 + 1]) *
                  smooth(0.05, 1.0, a) *
                  hv *
                  (p.lt ? 0 : 1);
            q.w[1] += dy;
            if (q.c) q.c[1] += dy;
            if (F.hOut) {
              const o = F.hOut * g2;
              q.w = mad(q.w, S.Z, o);
              if (q.c) q.c = mad(q.c, S.Z, o);
            }
            if (p.core) tau *= mix(1, F.hFull, hv * smooth(0.2, 0.8, a));
            q.r *= mix(1, F.hSize, hv);
            tau *= p.hx ? hv : mix(1, (p.lt ? F.hLight : 1) * (1 - smooth(F.hLife * 0.7, F.hLife + 0.1, lf)), hv);
          }
          if (S.open) {
            tau *= 1 + dk2 * mix(1.2, 0.4, lf);
            if (sk > 0) tau *= mix(1, (kind === 'head' ? 1.3 : p.core ? 0.7 : 0.6) * (S.c.side !== sd ? 0.5 : 1), sk);
          }
          if (tau < (S.near ? 0.003 : 0.01)) continue;
          //
          if (S.near) tau *= smooth(0.003, 0.009, tau);
          const rel = mad(vel, S.X, -S.V * 0.7),
            sp = len(rel),
            young = 1 - smooth(0.05, 0.35, a);
          let ax = sp > 0.3 ? norm(rel) : mul(S.X, -1);
          const back = norm([-S.X[0] + p.off[0] * 0.5, 0.1 + p.off[1] * 0.3, -S.X[2] + p.off[2] * 0.5]);
          if (p.mode === 3) {
            const qa = sample(p.pa, a * p.k + 0.1, [0, 0, 0]),
              qb = sample(p.pa, Math.max(0, a * p.k - 0.1), [0, 0, 0]);
            ax = norm(mad(sub(S.toW(...qa), S.toW(...qb)), S.X, -0.3));
          } else if (p.mode === 5) ax = S.burst ? norm([-S.X[0], F.bTilt * (p.off[1] + 0.3), -S.X[2]]) : mul(S.X, -1);
          else if (p.mode === 6) {
            const qa = sample(p.pa, a * p.k + 0.25, [0, 0, 0]),
              qb = sample(p.pa, Math.max(0, a * p.k - 0.25), [0, 0, 0]);
            const dd = mad(sub(S.toW(...qa), S.toW(...qb)), S.X, -1.5);
            dd[1] = clamp(dd[1], -0.12, 0.12);
            ax = norm(dd);
          } else if (p.mode === 1) ax = norm([S.Z[0] - S.X[0] * 0.8, 0, S.Z[2] - S.X[2] * 0.8]);
          else {
            //
            if (!p.ax0) {
              const qa = sample(p.pa, 0.02, [0, 0, 0]),
                qb = sample(p.pa, 0.2, [0, 0, 0]);
              const d0 = sub(S.toW(...qa), S.toW(...qb));
              const lat = clamp(dot(d0, S.Z) / (len(d0) || 1), -1, 1);
              p.ax0 = norm(mad(back, S.Z, 0.35 * lat));
            }
            ax = norm(add(mul(p.ax0, young), mul(back, 1 - young + 0.01)));
          }
          const wk_ = S.burst ? smooth(0.08, 0.6, a) * (p.hd ? 0.3 : S.near ? F.bWkN : F.bWk) : smooth(0.1, 0.6, lf);
          const tl_ = S.burst ? (S.near ? smooth(F.tN0, F.tN1, a) : S.tm * smooth(F.t0, F.t1, a)) : 0,
            th_ = S.burst ? S.tm * (1 - smooth(0.1, S.near ? 0.55 : F.jT1, a)) : 0;
          const str =
            p.str +
            young * clamp(sp * 0.04, 0, vw && S.near ? 1.0 : 0.6) +
            (S.open ? F.dAge * (p.core ? 0.7 : 1) : 0.3) * lf +
            F.wStr * wk_ * (S.near ? (kind === 'under' ? 0.2 : 0.5) : S.open ? 0.6 : 1) +
            (S.near ? F.tStrN : F.tStr) * tl_ +
            (p.hd ? (S.near ? F.jThrustN : F.jThrust) * th_ : S.near ? 0 : F.jBody * th_);
          o2.spin =
            p.mode === 6
              ? p.spin * 0.15
              : p.mode === 0
                ? (p.spin + p.sv * a) * 0.5
                : S.near
                  ? (p.spin * 0.6 + p.sv * a * (p.hd ? F.hSpin : 3)) * (1 - 0.6 * wk_)
                  : p.mode === 1 || p.mode === 5
                    ? p.spin * 0.1
                    : p.spin * 0.25;
          o2.flip = p.mode === 1 ? undefined : p.flip;
          o2.classic = S.near;
          if (S.near) {
            o2.gy = S.by + F.sGy + 0.08 * p.off[1] - 0.15 * young;
            o2.gf = F.sGf;
            o2.bright = p.bright * S.kB * (1 + (S.burst ? F.hYN : 0.2) * young) * (q.b || 1) * mix(1, F.tBN, tl_);
            o2.soft = kind === 'under' ? 0.25 : 1;
            o2.glow = 1;
            o2.shade = 0.7;
            o2.lod = 0.6;
            o2.seed = 0;
            o2.soften = Math.max(0.05, (kind === 'under' ? 0.4 : 1) * F.sRound * (1 - 0.6 * young));
            o2.trans = 0;
            o2.field = 0;
            o2.ctr = null;
            o2.deck = false;
            o2.side = 0;
            o2.guard = kind === 'curl' ? 0 : kind === 'surge' ? F.sHG : S.burst ? 0.5 : 1;
            o2.veil = kind === 'under' ? F.sFarV : kind === 'surge' || S.burst ? F.sVeil * 0.7 : F.sVeil;
            if (S.burst) {
              o2.flip = undefined;
              o2.lod = 0.3;
              o2.trans = (p.hd ? (p.hd > 1 ? F.hFeath2 : F.hFeath) : F.bFeath) * mix(F.fA0, 1, smooth(0.15, F.fA1, a));
              o2.guard = mix(0.5, F.tGuard, tl_);
            }
            if (p.hd) {
              o2.lod = 0.1 + F.hLodN * th_;
              o2.shade = 0.9;
              o2.grad = F.hGrad;
              o2.veil = F.sVeil * 0.6;
            }
            if (p.haze) {
              o2.veil = 0;
              o2.lod = 2.2;
              o2.guard = 0.5;
              o2.shade = 0.4;
            }
            emit(
              q.w,
              q.r * (1 - F.wFlat * wk_) * (1 - F.tFlatN * tl_) * (p.hd ? 1 - F.hFlatY * th_ : 1),
              ax,
              q.r * str,
              tau * mix(1, F.wThin, wk_),
              p.take,
              p.ph0 + lf * 0.8,
              Math.min(
                1,
                (p.hd ? F.bHeadE : S.burst ? F.bEroN : 1) *
                  Math.min(
                    1,
                    smooth(0.25, 1, lf) * (p.take >= 4 ? 0.5 : 0.8) * (p.haze ? 0.4 : kind === 'surge' ? 1 : F.sEro) +
                      F.wEro * wk_ * 0.6,
                  ) +
                  F.tEroN * tl_ +
                  (p.hd ? F.hEroN * th_ : 0),
              ),
              vel,
              o2,
            );
            o2.grad = undefined;
            continue;
          }
          o2.gy = S.open ? -1e5 : S.by + floorOf(S, p, q.z) - 0.15;
          o2.gf = Math.max(0.25, q.r * 0.6);
          o2.bright =
            p.bright *
            S.kB *
            (1 + (S.burst ? F.hY : 0.15) * young) *
            (S.open ? 1.1 : 1 + F.rBright * S.rev) *
            mix(1, F.tB, tl_);
          o2.soft = S.open ? 1 + 0.8 * hv : 1;
          o2.glow = 1;
          o2.shade = 1;
          o2.lod = S.open ? 0.3 : 0.5 + 0.6 * S.rev + (S.solid ? 0.5 : 0);
          o2.seed = p.ph0 * 4;
          o2.soften = p.veil && !S.open ? 1 : S.open ? F.dSoft : S.solid ? F.vSoft : F.gSoft;
          o2.trans = S.open ? 0.12 : undefined;
          o2.field = S.open
            ? F.dFib * (p.core ? 0.3 : 1.0) * (0.6 + 0.8 * smooth(0.1, 0.7, lf))
            : (p.wisp ? 0.4 : 1) * (0.25 + 0.75 * smooth(0.15, 0.7, lf)) * mix(S.solid ? F.vField : 1, F.rField, S.rev);
          o2.out = S.burst
            ? decayOf(S, p, a)
            : S.solid
              ? Math.pow(1 - clamp((lf - 0.3) / 0.68, 0, 1), 1.4)
              : 1 - smooth(mix(p.fade, 1, 0.35), 0.97, lf);
          if (p.wisp) o2.out *= smooth(0.1, 0.3, lf);
          if (S.rev > 0 || S.burst === 'R') o2.out *= mix(1, F.rOut, S.burst ? 1 : S.rev);
          if (S.burst) o2.out *= smooth(0.0, inOf(S, p), a);
          o2.out *= q.ik * mix(1, S.open ? 1 : F.wThin, wk_) * S.kD;
          o2.gm = 1;
          if (S.SH) {
            o2.flip = undefined;
            o2.lod = p.hd ? S.SH.lod + F.hLod * th_ : S.SH.lod + 0.4;
            o2.field *= S.SH.field * (p.hd ? 0.6 : 1) * mix(1, F.tField, tl_);
            if (p.hd && !S.open) o2.soften = mix(S.SH.soft, 1, Math.max(th_, tl_));
            o2.gm = Math.max(F.tG * Math.min(1, o2.out * 5), Math.min(1, o2.out * 1.25));
          }
          o2.ctr = p.core || !S.open ? q.c : null;
          o2.R = q.R0;
          //
          if (mc && F.vShare > 0) {
            const s_ = F.vShare * (1 - tl_);
            o2.ctr = [mix(q.c[0], mc.c[0], s_), mix(q.c[1], mc.c[1], s_), mix(q.c[2], mc.c[2], s_)];
            o2.R = mix(q.R0, mc.R0 * 1.3, s_);
          }
          if (p.halo) {
            o2.soften = 1;
            o2.lod = 1.5;
            o2.gm *= 0.3;
          }
          o2.deck = S.open;
          o2.guard = 0;
          o2.side = F.gSide;
          const ero0 = Math.min(
            1,
            smooth(0.25, 1, lf) * (p.take >= 4 ? 0.25 : 0.6) * mix(S.solid ? 0.8 : 1, F.rEro, S.rev) +
              F.wEro * wk_ * (p.take >= 4 ? 0.6 : 1),
          );
          const ero = S.burst
            ? Math.min(
                1,
                ero0 * (p.hd ? F.bHeadE : F['bEro' + S.burst]) +
                  (S.open ? F.tEroD : F.tEro) * tl_ +
                  (p.hd ? F.hEro * th_ : 0),
              )
            : ero0;
          const rr = S.open ? q.r * (1 + 0.3 * dk2 * (1 - 0.5 * lf)) * (1 - 0.28 * sk) : q.r;
          emit(
            q.w,
            rr * (1 - F.wFlat * wk_) * (1 - F.tFlat * tl_) * (p.hd ? 1 - F.hFlat * th_ : 1),
            ax,
            rr * (S.open ? mix(str, 1.1, 0.4 * sk) : S.solid ? mix(str, 1.1, 0.1 * F.vLoose) : str),
            tau,
            p.take,
            p.ph0 + lf * 0.8,
            ero,
            vel,
            o2,
          );
        }
      }
      o2.ctr = null;
      o2.out = 1;
      o2.gm = 1;
      o2.trans = undefined;
      o2.deck = false;
      o2.side = 0;
      o2.guard = 0;
      o2.veil = 0;
      for (const e of emitters) {
        if (t < e.lo || t > e.hi + e.life * 1.3) continue;
        if (vw && e.front) continue;
        if (!vw && e.only) continue;
        if (e.far && camD > e.far) continue;
        const fk = e.far ? 1 - smooth(e.far * 0.7, e.far, camD) : 1;
        const V = speedAt(t);
        if (e.rib > 0) {
          const pts = [],
            RN = 12;
          let any = false;
          for (let i = 0; i <= RN; i++) {
            const u = i / RN,
              a = e.rib * u * (0.5 + 0.5 * u),
              k = e.on(t - a),
              q = emitAt(e, t - a, a, null);
            if (k > 0.01) any = true;
            pts.push({
              u,
              w: q.w,
              f: (t - a) * 10,
              wd: Math.max(q.r * e.ribW * 1.3, 0.03) * (e.kick ? 0.7 + 0.4 * k : 1),
              tau: e.ribTau * k * fk * (1 - smooth(0.35, 1, u)),
            });
            if (vw && e.classic) {
              const P = pts[i],
                tw = t - a,
                wv = 0.8 * e.H * u * 0.24,
                wz = Math.sin(tw * 8 + e.seed) * 0.06 * wv;
              P.w[1] += (Math.sin(tw * 9 + e.seed * 2) * 0.05 + Math.sin(tw * 17 + e.seed) * 0.02) * wv;
              P.w[0] += TZ[0] * wz;
              P.w[2] += TZ[2] * wz;
              const bk2 =
                (Math.sin(tw * 12 + Math.sign(e.p[2])) * 0.6 + Math.sin(tw * 19 + 1.3) * 0.4) *
                smooth(0.1, 0.6, u) *
                0.6;
              P.f = tw * 8;
              P.wd =
                Math.max((0.03 + 0.25 * (0.5 * (1 - Math.exp(-a / e.T)) + Math.sqrt(a))) * 0.7 * 1.3, 0.03) *
                mix(1, 1.6, u * 0.6) *
                (1 + 0.3 * bk2) *
                (e.feed ? F.jFeedW : 1);
              P.tau *=
                0.7 *
                F.jNearT *
                (1 + 0.45 * bk2) *
                (1 - smooth(0.5, 0.9, u)) *
                (Math.sign(e.p[2]) !== sd ? 1 - 0.25 * smooth(1.5, 3, Math.abs(C[2])) : 1);
              continue;
            }
            if (e.cj) {
              const P = pts[i],
                tw = t - a,
                wv = F.jWave * e.H * u * (e.classic ? 0.4 * F.jNear : 0.8),
                wz = Math.sin(tw * 8 + e.seed) * 0.06 * wv;
              P.w[1] += (Math.sin(tw * 9 + e.seed * 2) * 0.05 + Math.sin(tw * 17 + e.seed) * 0.02) * wv;
              P.w[0] += TZ[0] * wz;
              P.w[2] += TZ[2] * wz;
              const bk2 =
                (Math.sin(tw * 12 + Math.sign(e.p[2])) * 0.6 + Math.sin(tw * 19 + 1.3) * 0.4) *
                smooth(0.1, 0.6, u) *
                F.jRag *
                (e.classic ? F.jNear : 1);
              P.f = tw * 8;
              P.wd *= e.classic ? mix(1.1, F.jWide, Math.sqrt(u)) : mix(0.7, F.jWide, u) * (1 + 0.3 * bk2);
              P.tau *=
                F.jTau *
                (1 - (e.classic ? 0.2 : 0.5) * smooth(0.1, 0.7, u)) *
                (e.classic ? F.jNearT : 1) *
                (1 + 0.45 * bk2) *
                (e.classic && Math.sign(e.p[2]) !== sd ? 1 - F.jFar * smooth(1.5, 3, Math.abs(C[2])) : 1);
            }
          }
          if (any)
            drawRibbon(pts, cam, ribbon, mul(TX, V), e.seed * 0.137, {
              bright: e.bright,
              shade: e.shade ?? 0.4,
              classic: e.classic || (!e.gnd && t > slipBeg && t < slipEnd),
              turb: e.classic ? 1 : 0,
              rag: e.cj ? (vw && e.classic ? 0.6 : F.jRag * (e.classic ? F.jNear : 1)) : 0,
              sharp: e.feed ? F.jSharpN : 0,
              deck: !!e.dk,
              gy: e.gnd ? P0[1] + (e.gnd === true ? 0.02 : e.gnd) : -1e5,
            });
        }
        const i1 = Math.floor(t * e.rate),
          i0 = Math.floor((t - e.life * 1.3) * e.rate);
        for (let i = i0; i <= i1; i++) {
          const h = (k) => hash(i + 100000, e.seed * 20 + k),
            te = (i + h(0) * 0.8) / e.rate,
            a = t - te;
          if (a <= 0) continue;
          const lfT = e.life * (0.7 + 0.6 * h(1));
          if (a >= lfT) continue;
          const k = e.on(te);
          if (k < 0.02) continue;
          const j = {
            k: (0.85 + 0.3 * h(2)) * (e.kick ? 0.7 + 0.4 * k : 1),
            sz: 0.7 + 0.6 * h(3),
            o: [h(4) - 0.5, h(5) - 0.5, h(6) - 0.5].map((v) => v * 2),
          };
          const lf = a / lfT,
            q = emitAt(e, te, a, j),
            q2 = emitAt(e, te, a + 0.03, j),
            vel = mul(sub(q2.w, q.w), 33);
          const rel = mad(vel, TX, -V),
            ax = norm(add(rel, [0, 0.01, 0]));
          const tau =
            (vw && e.classic ? F.nBleed * mix(0.6, 1.3, swellAt(te)) : 1) *
            e.tau *
            k *
            fk *
            smooth(0, 0.04, a) *
            (1 - smooth(0.4, 1, lf)) *
            (e.classic && Math.sign(e.p[2]) !== sd ? 1 - smooth(1.5, 3, Math.abs(C[2])) : 1);
          const take = e.takes[(h(9) * e.takes.length) | 0];
          o2.spin = (h(7) - 0.5) * 1.0;
          o2.flip = h(8) < 0.5 ? -1 : 1;
          o2.gy = e.classic
            ? P0[1] + F.sGy - 0.15 * (1 - smooth(0.05, 0.35, a))
            : e.gnd
              ? P0[1] + (e.gnd === true ? 0.02 : e.gnd)
              : -1e5;
          o2.gf = e.classic ? F.sGf : 0.3;
          o2.deck = !!(e.cj && e.dk);
          o2.bright = e.bright;
          o2.lod = 0;
          o2.seed = h(11);
          o2.soften = e.classic ? Math.max(0.05, F.sRound * smooth(0.05, 0.4, a)) : (e.soften ?? 0.4);
          o2.field = 0;
          o2.soft = 0.8;
          o2.glow = 1;
          o2.shade = e.shade ?? 0.7;
          o2.classic = !!e.classic || (!e.gnd && te > slipBeg && te < slipEnd);
          o2.guard = e.classic ? 1 : 0;
          if (vw && e.classic) q.r *= mix(0.6, 1, smooth(0.02, 0.3, a));
          emit(
            q.w,
            q.r * 1.3,
            ax,
            q.r * 1.3 * (e.str + clamp(len(rel) * 0.05, 0, 0.8)),
            tau,
            take,
            0.1 + 0.2 * h(10) + lf * 0.7,
            smooth(0.3, 1, lf) * (take >= 4 ? 0.4 : 0.7),
            vel,
            o2,
          );
        }
      }
    },
  };
}
