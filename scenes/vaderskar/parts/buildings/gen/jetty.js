import {
  MAT,
  VF,
  T,
  RY,
  RX,
  RZ,
  frame,
  chain,
  mul,
  xf,
  add,
  sub,
  mad,
  dot,
  cross,
  len as vlen,
  norm,
  scale,
  clamp,
  lerp,
  smooth,
  makeRng,
  hash1,
  hashStr,
  noise2,
  fbm2,
  scale3,
  mix3,
  spline,
} from '../core/geo.js';
import { PANEL, MODE } from '../core/kit.js';
import {
  TAU,
  rngFor,
  tint,
  vlerp,
  WOOD,
  ROPE,
  mat,
  face,
  faceAuto,
  beam,
  box,
  log,
  rope,
  sagLine,
  coil,
  torus,
  lathe,
  stone,
  stoneCol,
  deckPanel,
  cleat,
  ring,
  bolt,
  lifebuoy,
  tyre,
  WX,
  wxSet,
  noteJetty,
  noteTies,
} from './jetty-timber.js';
import { JETTY_LOOKS } from './jetty-looks.js';

const fin = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
const DECK = [0.318, 0.3, 0.274];

const HARBOUR = /^jetty[0-5]$|^walk-h2$/;

function otherJetties(spec, ctx, L) {
  let list = ctx.others;
  const lay = ctx.layout && Array.isArray(ctx.layout.jetties) ? ctx.layout.jetties : null;
  if (!Array.isArray(list)) {
    list = [];
    if (lay && ctx.fromWorld && isFinite(spec.x0))
      for (const j of lay) {
        if (
          j === spec ||
          (j.id !== undefined && j.id === spec.id) ||
          (j.x0 === spec.x0 && j.z0 === spec.z0 && j.x1 === spec.x1 && j.z1 === spec.z1)
        )
          continue;
        const a = ctx.fromWorld([j.x0, 0, j.z0]),
          b = ctx.fromWorld([j.x1, 0, j.z1]);
        list.push({ ...j, x0: a[0], z0: a[2], x1: b[0], z1: b[2] });
      }
  }
  const key = (x, z) => {
    const p = ctx.toWorld ? ctx.toWorld([x, 0, z]) : [x, 0, z];
    return Math.round(p[0] * 10) * 100003 + Math.round(p[2] * 10);
  };
  const myKey = key(0, 0);
  const out = [];
  for (const o of list) {
    const dx = o.x1 - o.x0,
      dz = o.z1 - o.z0,
      l = Math.hypot(dx, dz);
    if (!(l > 0.1)) continue;
    const cx = (o.x0 + o.x1) / 2,
      cz = (o.z0 + o.z1) / 2;
    if (Math.hypot(cx, cz) < 0.01) continue;
    if (Math.hypot(cx, cz) > (l + L) / 2 + 8) continue;
    out.push({
      cx,
      cz,
      ux: dx / l,
      uz: dz / l,
      hl: l / 2,
      hw: clamp(fin(o.w, 2), 0.8, 8) / 2,
      y: fin(o.y, NaN),
      key: key(cx, cz),
      myKey,
    });
  }
  return out;
}

function rectDist(o, x, z) {
  const dx = x - o.cx,
    dz = z - o.cz;
  const a = Math.abs(dx * o.ux + dz * o.uz) - o.hl,
    b = Math.abs(-dx * o.uz + dz * o.ux) - o.hw;
  return a > 0 && b > 0 ? Math.hypot(a, b) : Math.max(a, b);
}

function profile(G, L, hw, H) {
  const du = 0.25,
    nS = Math.ceil(L / du) + 1;
  const gMax = new Float32Array(nS),
    gMid = new Float32Array(nS),
    gMin = new Float32Array(nS);
  for (let i = 0; i < nS; i++) {
    const u = Math.min(L, i * du);
    let mx = -1e9,
      mn = 1e9,
      s = 0;
    for (let k = -3; k <= 3; k++) {
      const h = G(u, (k / 3) * hw);
      mx = Math.max(mx, h);
      mn = Math.min(mn, h);
      s += h;
    }
    gMax[i] = mx;
    gMin[i] = mn;
    gMid[i] = s / 7;
  }
  const samp = (A, u) => {
    const f = clamp(u / du, 0, nS - 1),
      i = Math.min(nS - 2, Math.floor(f));
    return lerp(A[i], A[i + 1], f - i);
  };
  const prof = new Float32Array(nS),
    need = (i) => Math.max(H, gMid[i] + 0.14, gMax[i] + 0.12);
  for (let i = 0; i < nS; i++) prof[i] = need(i);
  const slope = 0.2 * du;
  for (let i = 1; i < nS; i++) prof[i] = Math.max(prof[i], prof[i - 1] - slope);
  for (let i = nS - 2; i >= 0; i--) prof[i] = Math.max(prof[i], prof[i + 1] - slope);
  const hullOf = (a, b) => {
    const S = [];
    for (let i = a; i <= b; i++) {
      while (S.length > 1) {
        const p = S[S.length - 2],
          q = S[S.length - 1];
        if ((prof[q] - prof[p]) * (i - q) <= (prof[i] - prof[q]) * (q - p)) S.pop();
        else break;
      }
      S.push(i);
    }
    return S;
  };
  const lay = (a, b, depth) => {
    if (b - a < 4) return;
    const S = hullOf(a, b);
    let worst = 0,
      wi = -1;
    for (let k = 0; k < S.length - 1; k++)
      for (let i = S[k] + 1; i < S[k + 1]; i++) {
        const d = lerp(prof[S[k]], prof[S[k + 1]], (i - S[k]) / (S[k + 1] - S[k])) - prof[i];
        if (d > worst) {
          worst = d;
          wi = i;
        }
      }
    if (worst > 0.3 && depth < 4 && wi - a > 12 && b - wi > 12) {
      lay(a, wi, depth + 1);
      lay(wi, b, depth + 1);
      return;
    }
    for (let k = 0; k < S.length - 1; k++)
      for (let i = S[k] + 1; i < S[k + 1]; i++)
        prof[i] = lerp(prof[S[k]], prof[S[k + 1]], (i - S[k]) / (S[k + 1] - S[k]));
  };
  for (let i = 0; i < nS;) {
    if (prof[i] <= H + 0.005) {
      i++;
      continue;
    }
    let j = i;
    while (j < nS - 1 && prof[j + 1] > H + 0.005) j++;
    lay(Math.max(0, i - 1), Math.min(nS - 1, j + 1), 0);
    i = j + 1;
  }
  for (let it = 0; it < 3; it++) {
    const c = prof.slice();
    for (let i = 1; i < nS - 1; i++) prof[i] = Math.max(need(i), (c[i - 1] + 2 * c[i] + c[i + 1]) / 4);
  }
  return { du, nS, gMax, gMid, gMin, samp, prof, need };
}

function plan(spec, ctx) {
  const look = { ...(JETTY_LOOKS[spec.id] || {}) };
  for (const k of [
    'style',
    'deck',
    'age',
    'fit',
    'ladder',
    'tall',
    'slip',
    'clutter',
    'rail',
    'tyres',
    'buoy',
    'bollards',
  ])
    if (spec[k] !== undefined) look[k] = spec[k];
  const seed = Math.floor(fin(+ctx.seed, 1));
  const R = rngFor(seed, 1);
  let L = fin(spec.len, NaN);
  if (!(L > 0)) L = isFinite(spec.x0) && isFinite(spec.x1) ? Math.hypot(spec.x1 - spec.x0, spec.z1 - spec.z0) : 12;
  L = clamp(L, 1.5, 120);
  const W = clamp(fin(spec.w, 2), 0.8, 8),
    hw = W / 2;
  const G0 = (x, z) => fin(ctx.ground ? ctx.ground(x, z) : -2, 0);
  const others = otherJetties(spec, ctx, L);
  const endH = (s) => {
    let h = 0;
    for (const e of [-1.5, 0, 1, 2.5]) for (const z of [-hw * 0.7, 0, hw * 0.7]) h += G0(s * (L / 2 + e), z);
    return h / 12;
  };
  const near = (x, z, r) => others.some((o) => rectDist(o, x, z) < r);
  const hA = endH(-1),
    hB = endH(1);
  const flip = hB > hA + 0.6 && hA < 0.1 && !near(-L / 2, 0, 1.5) ? -1 : 1;
  const toX = (u) => flip * (u - L / 2),
    toZ = (v) => flip * v;
  const G = (u, v) => G0(toX(u), toZ(v));
  const touch = (u, v, r = 0) => {
    const x = toX(u),
      z = toZ(v);
    for (const o of others) if (rectDist(o, x, z) < r) return o;
    return null;
  };
  for (const o of others) o.wins = o.hw > hw + 0.05 || (Math.abs(o.hw - hw) <= 0.05 && o.key < o.myKey);
  const winners = others.filter((o) => o.wins);
  const covered = (u, v, r = 0) => {
    if (!winners.length) return false;
    const x = toX(u),
      z = toZ(v);
    for (const o of winners) if (rectDist(o, x, z) < r) return true;
    return false;
  };
  const big = clamp((W - 1.2) / 3 + (L - 8) / 60);
  const age0 = R.range(0.5, 0.92),
    age = clamp(fin(look.age, age0));
  const rStyle = R(),
    rDeck = R(),
    rTone = R(),
    rFit = R();
  let style = look.style;
  if (!['crib', 'pile', 'quay', 'trestle'].includes(style)) {
    if (W >= 3) style = rStyle < 0.55 ? 'crib' : rStyle < 0.85 ? 'quay' : 'pile';
    else if (W >= 2) style = rStyle < 0.45 ? 'crib' : rStyle < 0.85 ? 'pile' : 'trestle';
    else style = rStyle < 0.2 ? 'crib' : rStyle < 0.7 ? 'pile' : 'trestle';
  }
  let deck = look.deck;
  if (!['across', 'along', 'bays'].includes(deck))
    deck =
      W >= 2.8
        ? rDeck < 0.5
          ? 'bays'
          : rDeck < 0.85
            ? 'along'
            : 'across'
        : W >= 2
          ? rDeck < 0.6
            ? 'across'
            : 'along'
          : rDeck < 0.85
            ? 'across'
            : 'along';
  const tones = [1.0, 1.08, 0.86, 0.94, 1.04],
    warms = [0, -0.01, 0.03, 0.01, 0.04];
  const ti = Math.floor(rTone * tones.length);
  const base = look.base || (look.tone ? DECK : tint(DECK, tones[ti], warms[ti]));
  const bw = W >= 3 ? R.pick([0.145, 0.145, 0.17]) : R.pick([0.12, 0.145, 0.145]);
  const th = W >= 3 || bw > 0.16 ? 0.045 : R.pick([0.034, 0.034, 0.045]);
  const gap0 = R.range(0.011, 0.016) * lerp(0.6, 1, clamp((age - 0.5) * 2.5)),
    gap = look.gap ?? gap0;
  const fit = look.fit || (rFit < 0.4 ? 'cleat' : rFit < 0.7 ? 'ring' : 'post');
  const gRoot = (G(0, 0) + G(0, -hw * 0.8) + G(0, hw * 0.8)) / 3;
  let H = fin(spec.y, fin(spec.deckY, fin(spec.deckH, NaN)));
  const fixedH = H > 0.2 && H < 6;
  if (!fixedH) {
    H = lerp(0.55, 0.9, big) + R.jit(0.08);
    if (gRoot > 0.2) H = clamp(lerp(H, gRoot + 0.08, 0.6), 0.5, 1.2);
  } else R();
  if (winners.length) H -= 0.012;
  const { du, nS, gMax, gMid, gMin, samp, prof, need } = profile(G, L, hw, H);
  let u0 = 0,
    u1 = L;
  const full = (u) => covered(u, -hw * 0.9) && covered(u, 0) && covered(u, hw * 0.9);
  if (winners.length) {
    while (u0 < L * 0.6 && full(u0 + 0.05)) u0 += 0.05;
    while (u1 > L * 0.4 && full(u1 - 0.05)) u1 -= 0.05;
    if (u0 > 0) u0 = Math.max(0, u0 - 0.04);
    if (u1 < L) u1 = Math.min(L, u1 + 0.04);
  }
  const slipL = look.slip && u1 - u0 > 5 ? Math.min(fin(look.slip, 1.8), (u1 - u0) * 0.35) : 0;
  u1 -= slipL;
  const otherY = (o, u, v) => {
    if (!(o.y > 0.2 && o.y < 6)) return NaN;
    if (!o.pr) {
      const Lo = o.hl * 2;
      o.pr = profile(
        (a, b) => {
          a -= o.hl;
          return G0(o.cx + o.ux * a - o.uz * b, o.cz + o.uz * a + o.ux * b);
        },
        Lo,
        o.hw,
        o.y,
      );
    }
    const x = toX(u) - o.cx,
      z = toZ(v) - o.cz;
    return o.pr.samp(o.pr.prof, x * o.ux + z * o.uz + o.hl);
  };
  for (const [u, s] of [
    [u0, 1],
    [u1, -1],
  ]) {
    const x = toX(u - s * 0.3),
      z = toZ(0),
      o = winners.find((o) => rectDist(o, x, z) < 0.6);
    if (!o) continue;
    const ty = otherY(o, u, 0) - 0.012;
    if (!isFinite(ty)) continue;
    const d = ty - samp(prof, u);
    if (Math.abs(d) < 0.01) continue;
    const run = clamp(Math.abs(d) / 0.2, 1.5, Math.max(1.5, (u1 - u0) * 0.8));
    for (let i = 0; i < nS; i++) {
      const t = (i * du - u) * s;
      if (t > run) continue;
      const k = 1 - smooth(0, run, Math.max(0, t));
      prof[i] = Math.max(gMax[i] + 0.08, prof[i] + d * k);
    }
  }
  let lifted = false;
  for (let i = 0; i < nS; i++) if (Math.abs(prof[i] - H) > 0.01) lifted = true;
  const endInfo = (u, s) => {
    const joined =
      !!touch(u + s * 0.3, 0, 0.6) || !!touch(u + s * 0.3, hw * 0.7, 0.5) || !!touch(u + s * 0.3, -hw * 0.7, 0.5);
    const g = samp(gMid, u),
      y = samp(prof, u);
    let gOut = 0;
    for (const k of [-0.6, 0, 0.6]) gOut += G(u + s * 0.8, k * hw) / 3;
    return { u, s, joined, g, gOut, y, water: g < -0.05 && gOut < 0.1 };
  };
  const root = endInfo(u0, -1),
    head = endInfo(u1, 1);
  if (look.joined) head.joined = true;
  const span = u1 - u0;
  const pitchS = style === 'crib' ? R.range(3.6, 4.6) : style === 'quay' ? R.range(3.6, 4.8) : R.range(1.9, 2.6);
  const seams = look.seams && Math.abs(L - look.seams[look.seams.length - 1]) < 0.5 ? look.seams : null;
  const nB = seams ? seams.length - 1 : look.bays || Math.max(1, Math.round(span / pitchS)),
    bay = span / nB;
  const bU = [];
  for (let i = 0; i <= nB; i++) bU.push(seams ? clamp(seams[i], u0, u1) : u0 + i * bay);
  bU[0] = u0;
  bU[nB] = u1;
  const cribL = clamp(bay * 0.5, 1.3, 2.4);
  const sup = [];
  const settle = (0.025 + 0.08 * age * age) * (look.sag ?? 1);
  const J1 = rngFor(seed, 71);
  for (let i = 0; i <= nB; i++) {
    let u = bU[i];
    const inset = style === 'crib' ? Math.min(cribL / 2 + 0.1, span / 4) : 0.25;
    const wander = J1.jit(style === 'pile' || style === 'trestle' ? 0.22 : 0.1) * Math.min(1, bay / 2);
    if (i === 0) u = u0 + inset;
    if (i === nB) u = u1 - inset;
    else u += R.jit(0.08) + (deck === 'bays' ? 0 : wander);
    const k = (i === 0 && (!root.water || root.joined)) || (i === nB && head.joined) ? 0.2 : 1;
    sup.push({
      u,
      dy: -R() * settle * k * (0.4 + i / nB),
      roll: R.jit(settle * 0.6) * k,
      g: samp(gMid, u),
      gLo: samp(gMin, u),
    });
  }
  const sagA = (0.006 + 0.03 * age) * (look.sag ?? 1);
  const defl = (u, v) => {
    let i = 0;
    while (i < nB - 1 && u > sup[i + 1].u) i++;
    const a = sup[i],
      b = sup[i + 1],
      f = clamp((u - a.u) / Math.max(0.1, b.u - a.u));
    return (
      lerp(a.dy, b.dy, f) + (lerp(a.roll, b.roll, f) * v) / hw - sagA * 4 * f * (1 - f) * (style === 'quay' ? 0.5 : 1)
    );
  };
  const Y = (u, v = 0) => {
    const p = samp(prof, u);
    return p + defl(u, v) * clamp((p - samp(gMax, u) - 0.06) / 0.2);
  };
  const nDel0 = Math.max(look.tone ? look.tone.length : 1, Math.round(span / R.range(3.5, 6))),
    nDel = look.tone && deck === 'bays' ? nB : nDel0;
  const del = [];
  for (let i = 0; i < nDel; i++) del.push({ k: R.range(0.9, 1.1), warm: R.jit(0.02), age: clamp(age + R.jit(0.12)) });
  if (nDel > 2 && R() < 0.5) {
    const d = del[nDel - 1];
    d.k *= 0.8;
    d.age = clamp(d.age + 0.1);
  }
  if (look.tone)
    del.forEach((d, i) => {
      const t = look.tone[Math.min(look.tone.length - 1, Math.floor(((i + 0.5) / nDel) * look.tone.length))];
      d.k = t * (0.97 + 0.06 * hash1(i, seed));
      d.warm = (hash1(i, seed + 7) - 0.5) * 0.03 + (look.warm || 0);
      if (t < 0.8) d.age = clamp(d.age + 0.12);
    });
  const repairs = [];
  const nRep0 = Math.floor(R() * 1.6 + (span / 14) * age),
    nRep = look.repairs ?? Math.max(1, nRep0);
  const REP = [
    [0.37, 0.3, 0.22],
    [0.4, 0.388, 0.366],
    [0.33, 0.305, 0.235],
  ];
  for (let i = 0; i < nRep; i++) {
    const at = look.repAt && look.repAt[i],
      fu = R.range(0.15, 0.92),
      fv = R.jit(hw * 0.6),
      rr = R.range(0.16, 0.36),
      ra = R.range(0.2, 0.45),
      ci = R() < 0.6 ? 1 : 0;
    const k = at && at[3] !== undefined ? at[3] : i === 0 ? ci : 1;
    repairs.push({
      u: u0 + (at ? at[0] : fu) * span,
      v: at ? at[1] * hw : fv,
      r: at ? at[2] : rr,
      age: k === 1 ? 0.55 : ra,
      col: REP[k],
    });
  }
  const sideDepth = (s) => {
    let d = 0;
    for (let i = 1; i <= 6; i++) d += G(u0 + (span * i) / 6, s * (hw + 2.5));
    return d / 6;
  };
  const dL = sideDepth(-1),
    dR = sideDepth(1);
  const moorSide0 = Math.abs(dL - dR) > 0.3 ? (dL < dR ? -1 : 1) : R() < 0.5 ? -1 : 1,
    moorSide = look.side || moorSide0;
  const blocked = (u, s) => !!touch(u, s * (hw + 0.4), 0.3) || !!touch(u, s * (hw + 1.2), 0.2);
  const wet = (u, s) => G(u, s * (hw + 0.8)) < -0.25;
  const joistD = deck === 'across' ? 0.17 : 0.12,
    strD = deck === 'across' ? 0 : 0.17;
  const frameD = th + joistD + strD;
  const P = {
    seed,
    L,
    W,
    hw,
    flip,
    toX,
    toZ,
    G,
    touch,
    covered,
    winners,
    others,
    style,
    deck,
    age,
    base,
    bw,
    th,
    gap,
    fit,
    H,
    lifted,
    Y,
    prof,
    samp,
    gMid,
    gMin,
    gMax,
    u0,
    u1,
    span,
    root,
    head,
    sup,
    nB,
    bay,
    bU,
    cribL,
    del,
    repairs,
    moorSide,
    blocked,
    wet,
    dL,
    dR,
    joistD,
    strD,
    frameD,
    big,
    looked: !!look.tone,
    defl,
  };
  P.dU = seams && nDel === nB ? bU : Array.from({ length: nDel + 1 }, (_, i) => u0 + (span * i) / nDel);
  P.delAt = (u) => {
    let i = 0;
    while (i < nDel - 1 && u >= P.dU[i + 1]) i++;
    return del[i];
  };
  P.meanK = del.reduce((s, d) => s + d.k, 0) / nDel;
  P.side = tint(base, lerp(1, P.meanK, 0.7) * 0.8);
  P.vary = look.vary ?? 1;
  P.seamK = look.seamK ?? 1.15;
  P.open = look.open !== undefined ? u0 + span * look.open : 1e9;
  P.holes = look.holes ?? (age > 0.85 ? 0.02 : 0);
  P.walk = R.jit(0.25) * Math.min(1, hw - 0.4);
  P.walkW = clamp(W * 0.3, 0.35, 0.8);
  const F = rngFor(seed, 2);
  P.fascia = deck !== 'across' || F() < 0.45;
  P.fender = W > 2 && F() < 0.6;
  P.over = P.fascia ? 0.01 : F.range(0.02, 0.06);
  P.cleats = [];
  const cStep = F.range(2.6, 3.8);
  for (const s of [-1, 1]) {
    if (s !== moorSide && W < 1.8 && F() < 0.7) continue;
    for (let u = u1 - F.range(0.4, 0.9); u > u0 + 1; u -= cStep * F.range(0.85, 1.2)) {
      const keep = F(),
        tie = F(),
        rc = F.pick([ROPE.white, ROPE.blue, ROPE.hemp, ROPE.grey, ROPE.green]);
      if (!wet(u, s) || blocked(u, s) || covered(u, s * hw)) continue;
      if (keep < 0.15) continue;
      P.cleats.push({ u, s, tie, rc, seed: Math.floor(keep * 1e6) });
    }
  }
  P.ladder = null;
  const wantL = F() < (W > 1.5 ? 0.75 : 0.45);
  if ((look.ladder ?? wantL) && span > 4) {
    const kind = F() < 0.6 ? 'metal' : 'wood',
      atEnd = F() < 0.4,
      off = F.range(0.8, 2.2),
      vv = F.jit(Math.max(0, hw - 0.6));
    if (atEnd && head.water && !head.joined && G(u1 + 0.6, vv) < -0.5) P.ladder = { end: true, u: u1, v: vv, kind };
    else
      for (const s of [moorSide, -moorSide]) {
        const u = u1 - off;
        if (G(u, s * (hw + 0.6)) < -0.5 && !blocked(u, s)) {
          P.ladder = { end: false, u, s, kind };
          break;
        }
      }
    if (P.ladder && !P.ladder.end)
      P.cleats = P.cleats.filter((c) => c.s !== P.ladder.s || Math.abs(c.u - P.ladder.u) > 0.8);
  }
  P.bollards = [];
  const wantBo = F() < 0.7;
  if (W >= 2.4 && (look.bollards ?? wantBo)) {
    const kind = F() < 0.65 ? 'wood' : 'iron';
    for (const s of [-1, 1])
      if (wet(u1 - 0.4, s) && !blocked(u1 - 0.4, s) && !head.joined)
        P.bollards.push({ u: u1 - 0.3, v: s * (hw - 0.25), kind });
    for (let u = u1 - 6; u > u0 + 3; u -= 6)
      if (wet(u, moorSide) && !blocked(u, moorSide)) P.bollards.push({ u, v: moorSide * (hw - 0.25), kind });
    P.cleats = P.cleats.filter((c) => !P.bollards.some((b) => Math.sign(b.v) === c.s && Math.abs(b.u - c.u) < 1));
    if (P.ladder && P.ladder.end) P.ladder.v = clamp(P.ladder.v, -hw + 0.9, hw - 0.9);
  }
  P.rail = null;
  const wantR = F() < 0.3;
  if (look.rail ?? (W < 2.2 && span > 6 && wantR && !look.tone)) {
    const s = -moorSide;
    let a = u0 + 0.6,
      b = Math.min(u1 - 1.5, u0 + span * F.range(0.5, 0.9));
    while (a < b && blocked(a, s)) a += 0.5;
    let e = a;
    while (e < b && !blocked(e + 0.5, s)) e += 0.5;
    if (e - a > 2.5) {
      P.rail = { s, a, b: e };
      P.cleats = P.cleats.filter((c) => c.s !== s || c.u > e + 0.5);
      if (P.ladder && P.ladder.s === s) P.ladder = null;
    }
  }
  P.tyres = [];
  const wantT = F() < (W > 2.2 ? 0.55 : 0.25);
  if (look.tyres ?? wantT)
    for (let u = u1 - F.range(0.7, 1.4); u > u0 + 1.5; u -= F.range(1.6, 2.6)) {
      if (
        F() < 0.2 ||
        G(u, moorSide * (hw + 0.8)) > -0.1 ||
        blocked(u, moorSide) ||
        covered(u, moorSide * hw, 0.3) ||
        (P.ladder && P.ladder.s === moorSide && Math.abs(P.ladder.u - u) < 0.9)
      )
        continue;
      P.tyres.push({ u, s: moorSide, dy: F.jit(0.06) });
    }
  P.extras = [];
  const nX0 = W < 1.4 ? (F() < 0.3 ? 1 : 0) : Math.floor(F() * 2.2 + (W > 3 ? 1 : 0)),
    nX = fin(look.clutter, nX0);
  for (let i = 0; i < nX; i++) {
    const kind = F.pick(
      W > 2.6 ? ['coil', 'crate', 'buoy', 'coil', 'planks', 'bucket', 'stack'] : ['coil', 'coil', 'bucket', 'buoy'],
    );
    const u = u0 + span * F.range(0.45, 0.93),
      s = F() < 0.5 ? -1 : 1,
      v = s * Math.max(0, hw - F.range(0.35, 0.6));
    if (covered(u, v, 0.8) || touch(u, v, 0.8)) continue;
    if (P.ladder && Math.abs(P.ladder.u - u) < 1.2) continue;
    if (P.bollards.some((b) => Math.hypot(b.u - u, b.v - v) < 0.8)) continue;
    P.extras.push({ kind, u, v, yaw: F() * TAU, seed: Math.floor(F() * 1e6) });
  }
  if (look.items)
    P.extras = look.items.map((it, i) => ({
      kind: it[0],
      u: u0 + span * it[1],
      v: it[2] * hw,
      yaw: it[3] || 0,
      seed: seed + i * 31,
    }));
  P.hatch = look.hatch ? { u: u0 + span * look.hatch[0], v: look.hatch[1] * hw, a: look.hatch[2] || 0.6 } : null;
  P.taper = look.taper && !root.joined ? look.taper : 0;
  P.hwAt = (u) => (P.taper && u < u0 + P.taper ? lerp(hw * 0.3, hw, clamp((u - u0) / P.taper)) : hw);
  P.slipLevel = !!look.slipLevel;
  const ab0 = F() < 0.75 ? 'stone' : 'concrete';
  P.abut = look.abut || ab0;
  P.zinc = F() < 0.5;
  P.pileR = lerp(0.07, 0.115, big) * F.range(0.9, 1.1);
  const br0 = F() < 0.7;
  P.brace = look.brace ?? br0;
  P.tall = (style === 'pile' || style === 'trestle') && (look.tall ?? F() < 0.45);
  const th0 = F.range(0.45, 1.0);
  P.tallH = look.tallH ?? th0;
  if (P.tall) {
    P.fascia = false;
    P.fender = false;
  }
  P.slip = slipL;
  P.ramp = F() < 0.5;
  P.buoyPost = null;
  const wantBP = F() < 0.6;
  if (W >= 2.2 && span > 8 && (look.buoy ?? wantBP)) {
    const s = -moorSide,
      u = u1 - F.range(1.5, 4);
    if (
      !blocked(u, s) &&
      !covered(u, s * hw, 0.5) &&
      !(P.ladder && P.ladder.s === s && Math.abs(P.ladder.u - u) < 1.5)
    ) {
      P.buoyPost = { u, s, white: F() < 0.4 };
      P.cleats = P.cleats.filter((c) => c.s !== s || Math.abs(c.u - u) > 0.7);
      P.extras = P.extras.filter((x) => Math.abs(x.u - u) > 1 || Math.sign(x.v) !== s);
    }
  }
  const sq0 = F() < 0.4;
  P.squared = look.squared ?? sq0;
  P.logFender = style === 'quay' && (look.logFender ?? F() < 0.5);
  P.hero = !!look.hero;
  P.harbour = HARBOUR.test(String(spec.id));
  if (P.harbour) {
    P.gap = Math.max(P.gap, 0.016) * 1.35;
    P.vary = Math.min(P.vary, 1.1);
  }
  const li0 = F.range(0.3, 1);
  P.lichen = look.lichen ?? clamp((age - 0.6) * 2.5) * li0 * 0.5;
  if (P.harbour) P.lichen *= 0.6;
  if (P.tall) {
    P.cleats = P.cleats.filter((c, i) => i % 2 === 0);
    P.rail = null;
  }
  return P;
}

const BOARDS = [
  [0.5, 1.0, 0.0],
  [0.16, 0.86, 0.01],
  [0.12, 0.96, 0.05],
  [0.14, 1.13, -0.02],
  [0.08, 1.06, 0.03],
];

function groupK(P, u, v) {
  const across = P.deck === 'across',
    s = across ? u : v,
    t = across ? 0 : u;
  const n = noise2(s * 1.3 + 17.3, t * 0.22 + (P.seed % 89)) - 0.5;
  return 1 + n * 0.36 * P.vary;
}
function plankLook(P, u, v, R) {
  const d = P.delAt(u);
  const a = R(),
    b = R(),
    c = R();
  let pick = hash1(Math.floor(a * 1e6), 3),
    B = BOARDS[0];
  for (const q of BOARDS) {
    B = q;
    pick -= q[0];
    if (pick <= 0) break;
  }
  const own = lerp(1, B[1] * (0.93 + 0.14 * a), P.vary);
  let col = tint(P.base, d.k * own * groupK(P, u, v), d.warm + B[2] + (b - 0.5) * 0.04),
    age = clamp(d.age + (c - 0.5) * 0.24),
    fresh = false;
  const r = R(),
    r2 = R();
  for (const q of P.repairs) {
    const dist = P.deck === 'across' ? Math.abs(u - q.u) : Math.hypot((u - q.u) * 0.3, v - q.v);
    if (dist < q.r && r < 0.8) {
      fresh = true;
      age = q.age + r2 * 0.1;
      col = tint(mix3(q.col, scale3(P.base, d.k), 0.3 + q.age * 0.5), 0.94 + 0.12 * r2);
      break;
    }
  }
  if (!fresh && r > 0.985) {
    fresh = true;
    age = 0.55;
    col = tint(mix3([0.4, 0.388, 0.366], scale3(P.base, d.k), 0.5), 0.94 + 0.12 * r2);
  }
  if (!fresh && r2 < 0.04 * P.age) {
    col = tint(col, 0.72, 0.03);
    age = 1;
  }
  return { col, age, fresh, seed: R() };
}

function deckShade(P, u, v, look, g) {
  const walk =
    1 - smooth(P.walkW * 0.4, P.walkW * 1.3, Math.abs(v - P.walk) + (noise2(u * 0.4, P.seed % 50) - 0.5) * 0.4);
  const edge = 1 - smooth(0, 0.45, P.hw - Math.abs(v));
  const rootG = P.root.joined || P.looked ? 0 : 1 - smooth(0, 2.0, u - P.u0);
  const n = noise2(u * 0.45 + 11, v * 0.7 + (P.seed % 97)) * 0.65 + noise2(u * 1.7 + 3, v * 2.1 + (P.seed % 31)) * 0.35;
  const low = clamp(-P.defl(u, v) / 0.08);
  const old = look.fresh ? 0.4 : 1;
  let k =
    1.04 *
    (1 + (n - 0.5) * 0.4 * old * P.vary) *
    (1 + 0.06 * walk) *
    (1 - 0.16 * edge * P.age * old) *
    (1 - 0.2 * rootG) *
    (1 - 0.1 * low * old);
  let c = scale3(look.col, k);
  if (edge > 0.1 && !look.fresh) c = mix3(c, [c[0] * 0.97, c[1] * 0.98, c[2] * 0.92], edge * P.age * 0.8);
  if (rootG > 0) c = mix3(c, [c[0] * 1.05, c[1] * 0.99, c[2] * 0.92], rootG);
  let ln = 0;
  if (P.lichen > 0 && !look.fresh)
    ln =
      smooth(
        0.45,
        0.7,
        noise2(u * 1.1 + 5, v * 1.6 + (P.seed % 61)) * 0.7 + noise2(u * 3.1, v * 4 + 9) * 0.3 + (1 - walk) * 0.12,
      ) * P.lichen;
  for (const q of P.cleats) {
    const dd = Math.hypot(u - q.u, v - q.s * P.hw);
    if (dd < 0.5) c = mix3(c, [c[0] * 0.8, c[1] * 0.72, c[2] * 0.64], (1 - dd / 0.5) * 0.8);
  }
  g.ao = 1;
  for (const q of P.extras) {
    const rad = FOOT[q.kind] || 0.5,
      dd = Math.hypot((u - q.u) * (q.kind === 'timbers' || q.kind === 'planks' ? 0.4 : 1), v - q.v);
    if (dd < rad * 1.6) {
      const f = 1 - smooth(rad * 0.5, rad * 1.6, dd);
      c = scale3(c, 1 - 0.2 * f);
      g.ao = Math.min(g.ao, 1 - 0.5 * f);
    }
  }
  for (const q of P.bollards) {
    const dd = Math.hypot(u - q.u, v - q.v);
    if (dd < 0.6) g.ao = Math.min(g.ao, lerp(0.6, 1, dd / 0.6));
  }
  g.col = c;
  g.wear = look.fresh ? 0.1 : walk * 0.9 * (1 - ln);
  g.age = clamp(look.age - walk * 0.1 + edge * 0.08);
}
const LOD2K = 1.02,
  HATCH = [0.085, 0.08, 0.074];
const FOOT = { stack: 0.5, crate: 0.4, timbers: 0.5, planks: 0.4, coil: 0.3, buoy: 0.25, bucket: 0.2, tarp: 0.6 };

function buildDeck(g, P, Q) {
  const R = rngFor(P.seed, 3),
    lod = g.lod;
  const { u0, u1, hw, th, span } = P;
  const pitch = P.bw + P.gap;
  const X = (u) => u - P.L / 2;
  const pt = (u, v, dy = 0) => [X(u), P.Y(u, v) + dy, v];
  const stations = (a, b, tol, maxL) => {
    const out = [a];
    const split = (s, t, d) => {
      let worst = 0,
        wu = 0;
      for (let i = 1; i < 12; i++) {
        const u = lerp(s, t, i / 12);
        for (const v of [-hw, 0, hw]) {
          const e = Math.abs(P.Y(u, v) - lerp(P.Y(s, v), P.Y(t, v), i / 12));
          if (e > worst) {
            worst = e;
            wu = u;
          }
        }
      }
      if (d < 6 && t - s > 0.5 && (worst > tol || t - s > maxL)) {
        const m = worst > tol ? wu : (s + t) / 2;
        split(s, m, d + 1);
        split(m, t, d + 1);
      } else out.push(t);
    };
    if (P.taper && u0 + P.taper > a + 0.05 && u0 + P.taper < b - 0.05) {
      split(a, u0 + P.taper, 0);
      split(u0 + P.taper, b, 0);
    } else split(a, b, 0);
    return out;
  };
  const perPlank = lod === 1 && span * P.W < 160;
  mat(g, 'deck', P.base, { age: P.age });
  const across = P.deck === 'across';
  const id = across
    ? deckPanel(g, [X(u0), P.H, -hw], [0, 0, 1], [1, 0, 0], P.W, span, pitch, (P.seed % 100) / 100)
    : deckPanel(g, [X(u0), P.H, hw], [1, 0, 0], [0, 0, -1], span, P.W, pitch, (P.seed % 100) / 100);
  if (lod >= 1 && !perPlank) {
    const nDel = P.del.length;
    for (let i = 0; i < nDel; i++) {
      const a = P.dU[i],
        b = P.dU[i + 1],
        d = P.del[i];
      const look = {
        col: tint(P.base, d.k * (lod === 2 ? LOD2K : 1.0) * ((a + b) / 2 > P.open ? 0.62 : 1), d.warm),
        age: d.age,
        fresh: false,
      };
      const m = lod === 2 ? (P.W > 3 ? 3 : 2) : Math.max(2, Math.round(P.W / 0.6));
      const us = stations(a, b, lod === 2 ? 0.025 : 0.01, lod === 2 ? 4 : 1.5);
      const n = us.length - 1;
      g.panel = id;
      g.mode = MODE.DRAWN;
      g.ext = 0;
      const base = g.nv;
      for (let s = 0; s <= n; s++)
        for (let t = 0; t <= m; t++) {
          const u = us[s],
            v = lerp(-1, 1, t / m) * P.hwAt(u);
          const acc = [0, 0, 0];
          let wr = 0,
            ag = 0,
            ao = 0;
          const cell = P.W / m;
          for (let q = 0; q < 5; q++) {
            const vv = clamp(
              v +
                (q / 4 - 0.5) * cell * (t === 0 || t === m ? 0.5 : 1) +
                (t === 0 ? cell * 0.25 : t === m ? -cell * 0.25 : 0),
              -hw,
              hw,
            );
            const uu = clamp(u + (q / 4 - 0.5) * 1.6, a, b);
            deckShade(P, uu, vv, look, g);
            const gk = groupK(P, uu, vv);
            for (let c = 0; c < 3; c++) acc[c] += (g.col[c] * gk) / 5;
            wr += g.wear / 5;
            ag += g.age / 5;
            ao += g.ao / 5;
          }
          g.col = acc;
          g.wear = wr;
          g.age = ag;
          g.ao = ao;
          const p = pt(u, v, lod === 2 ? 0.035 : 0.018);
          g.vert(p[0], p[1], p[2], 0, 1, 0, across ? v : u, across ? u : v);
        }
      for (let s = 0; s < n; s++)
        for (let t = 0; t < m; t++) {
          const q = base + s * (m + 1) + t;
          if (lod === 1 && P.winners.length && P.covered((us[s] + us[s + 1]) / 2, lerp(-hw, hw, (t + 0.5) / m), -0.2))
            continue;
          g.quadI(q, q + 1, q + m + 2, q + m + 1);
        }
      g.panel = 0;
      g.mode = 0;
    }
    g.ao = 1;
    if (lod === 2 && P.deck === 'bays' && P.looked)
      for (let i = 1; i < P.nB; i++) {
        const u = P.bU[i];
        mat(g, 'deck', tint(P.base, P.delAt(u - 0.1).k * P.seamK * LOD2K), { age: P.age, seed: 0.3 });
        face(
          g,
          [pt(u - 0.14, -hw, 0.05), pt(u - 0.14, hw, 0.05), pt(u + 0.14, hw, 0.05), pt(u + 0.14, -hw, 0.05)],
          [0, 1, 0],
          [
            [0, 0],
            [P.W, 0],
            [P.W, 0.3],
            [0, 0.3],
          ],
        );
      }
    if (P.hatch) {
      const { u, v, a } = P.hatch,
        o = lod === 2 ? 0.06 : 0.03;
      mat(g, 'wood', HATCH, { age: 0.9, seed: 0.6 });
      face(g, [pt(u - a, v - a, o), pt(u - a, v + a, o), pt(u + a, v + a, o), pt(u + a, v - a, o)], [0, 1, 0]);
    }
    if (lod === 1) {
      if (P.deck === 'bays')
        for (let i = 1; i < P.nB; i++) {
          const u = P.bU[i];
          mat(g, 'deck', tint(P.base, P.delAt(u - 0.1).k * P.seamK), { age: P.age, seed: R() });
          face(
            g,
            [pt(u - 0.1, -hw, 0.024), pt(u - 0.1, hw, 0.024), pt(u + 0.1, hw, 0.024), pt(u + 0.1, -hw, 0.024)],
            [0, 1, 0],
            [
              [0, 0],
              [P.W, 0],
              [P.W, 0.2],
              [0, 0.2],
            ],
          );
        }
      for (const q of P.repairs) {
        mat(g, 'deck', mix3(q.col, P.base, q.age + 0.2), { age: q.age, seed: R() });
        const a = clamp(q.u - (across ? q.r * 0.6 : 1.2), u0, u1),
          b = clamp(q.u + (across ? q.r * 0.6 : 1.2), u0, u1);
        const c = across ? -hw : clamp(q.v - 0.3, -hw, hw),
          d = across ? hw : clamp(q.v + 0.3, -hw, hw);
        face(
          g,
          [pt(a, c, 0.026), pt(a, d, 0.026), pt(b, d, 0.026), pt(b, c, 0.026)],
          [0, 1, 0],
          across
            ? [
                [0, 0],
                [d - c, 0],
                [d - c, b - a],
                [0, b - a],
              ]
            : [
                [0, 0],
                [0, d - c],
                [b - a, d - c],
                [b - a, 0],
              ],
        );
      }
    }
    g.wear = 0;
    return;
  }
  const plank = (ua, va, ub, vb, w, look, o = {}) => {
    if (P.taper) {
      if (Math.abs(ua - ub) < 0.05) {
        const k = P.hwAt(ua);
        va = Math.max(va, -k);
        vb = Math.min(vb, k);
      } else {
        while (ua < ub && Math.abs(va) + w / 2 > P.hwAt(ua) + 0.01) ua += 0.05;
        if (ub - ua < 0.2) return;
      }
    }
    if (P.winners.length) {
      const len = Math.hypot(ub - ua, vb - va),
        n = Math.max(2, Math.ceil(len / 0.1));
      let i0 = -1,
        i1 = -1;
      for (let i = 0; i <= n; i++) {
        const f = i / n;
        if (!P.covered(lerp(ua, ub, f), lerp(va, vb, f), -0.03)) {
          if (i0 < 0) i0 = i;
          i1 = i;
        }
      }
      if (i0 < 0 || ((i1 - i0) / n) * len < 0.15) return;
      const A = [ua, va],
        B = [ub, vb];
      ua = lerp(A[0], B[0], i0 / n);
      va = lerp(A[1], B[1], i0 / n);
      ub = lerp(A[0], B[0], i1 / n);
      vb = lerp(A[1], B[1], i1 / n);
    }
    const len = Math.hypot(ub - ua, vb - va);
    const worn = look.fresh ? 0.2 : look.age;
    const lift = R.jit(0.007) * (0.2 + worn) * (P.harbour ? 1.5 : 1) + (look.fresh ? 0.006 : 0);
    const tiltA = R.jit(0.009) * worn,
      tiltB = R.jit(0.009) * worn + (R() < 0.08 * worn ? 0.018 : 0);
    const t = look.fresh ? Math.max(th, 0.034) : th;
    mat(g, 'deck', look.col, { age: look.age, seed: look.seed });
    g.panel = id;
    g.mode = MODE.GEO;
    const n = clamp(Math.round(len / Q.seg), 1, 8);
    const along = P.deck !== 'across';
    const s0 = along ? ua - P.j0 : va - P.j0;
    const path = (f) => {
      const u = lerp(ua, ub, f),
        v = lerp(va, vb, f);
      return [X(u), P.Y(u, v) - t / 2 + lift + lerp(tiltA, tiltB, f), v];
    };
    const dmg = R(),
      dl = R.range(0.25, 0.6),
      dw = R.range(0.35, 0.6);
    if (lod === 1) {
      const split1 = Q.bev && !look.fresh && worn > 0.6 && dmg < 0.12 * worn && len > 1 && !along;
      if (!split1) {
        if (Q.cup) {
          R();
          R();
        }
        R();
        R();
      }
      const du_ = (ub - ua) / len,
        dv = (vb - va) / len,
        hw2 = (w + (o.gap ?? P.gap) * 0.8) / 2,
        N = clamp(Math.ceil(len / 1.2), Math.abs(vb - va) > 1 ? 2 : 1, 5);
      const base = g.nv;
      g.ext = Math.min(0.5, hw2);
      g.aux = WX.strip;
      for (let i = 0; i <= N; i++) {
        const f = i / N,
          p = path(f);
        deckShade(P, lerp(ua, ub, f), lerp(va, vb, f), look, g);
        g.col = scale3(g.col, 1.0);
        for (const s of [-1, 1])
          g.vert(p[0] - dv * hw2 * s, p[1] + t / 2 + 0.02, p[2] + du_ * hw2 * s, 0, 1, 0, s0 + 60.3 + f * len, s * hw2);
      }
      for (let i = 0; i < N; i++) {
        const q = base + i * 2;
        g.quadI(q, q + 1, q + 3, q + 2);
      }
      g.ext = 0;
      g.aux = 0;
      g.ao = 1;
      return;
    }
    if (Q.bev && !look.fresh && worn > 0.6 && dmg < 0.12 * worn && len > 1 && !along) {
      const f = 1 - dl / len,
        flipE = dmg < 0.06 * worn;
      const pth = (a, b, off) => (t2) => {
        const p = path(lerp(a, b, t2));
        p[0] += off;
        return p;
      };
      const common = { bev: 0.005, flat: true, bottom: false, u0: s0 + 0.3 + 60, sideAO: 0.5, sideK: 0.8, endK: 0.75 };
      const A = flipE ? 1 - f : 0,
        B = flipE ? 1 : f,
        C0 = flipE ? 0 : f,
        C1 = flipE ? 1 - f : 1;
      const fnr = (a, b) => (t2) => deckShade(P, lerp(ua, ub, lerp(a, b, t2)), lerp(va, vb, lerp(a, b, t2)), look, g);
      const m = pth(A, B, 0);
      beam(g, m(0), m(1), w, t, [0, 1, 0], {
        ...common,
        n: Math.max(1, n - 1),
        path: m,
        fn: fnr(A, B),
        caps: flipE ? 1 : 3,
      });
      const w1 = w * dw,
        w2 = w - w1 - 0.008,
        cut = 0.08 / len;
      const p1 = pth(C0, C1, -w / 2 + w1 / 2),
        p2 = pth(flipE ? C0 + cut : C0, flipE ? C1 : C1 - cut, w / 2 - w2 / 2);
      beam(g, p1(0), p1(1), w1, t, [0, 1, 0], { ...common, fn: fnr(C0, C1), caps: flipE ? 3 : 1 });
      beam(g, p2(0), add(p2(1), [0, flipE ? 0 : -0.008, 0]), w2, t, [0, 1, 0], {
        ...common,
        fn: fnr(C0, C1),
        caps: flipE ? 3 : 1,
      });
      return;
    }
    beam(g, path(0), path(1), w, t, [0, 1, 0], {
      n,
      path: n > 1 ? path : null,
      bev: Q.bev ? (P.harbour ? 0.008 : 0.004) + 0.003 * worn : 0,
      flat: true,
      bottom: false,
      cup: Q.cup ? (R() < 0.5 ? 1 : -0.6) * 0.003 * worn * R() + 0.0006 : 0,
      twist: R.jit(0.07) * worn,
      crook: R.jit(0.006) * worn,
      u0: s0 + 0.3 + 60,
      sideAO: P.harbour ? 0.35 : 0.5,
      sideK: P.harbour ? 0.65 : 0.8,
      endK: 0.75,
      caps: o.caps ?? 2,
      fn: (f, c) => deckShade(P, lerp(ua, ub, f), lerp(va, vb, f), look, g),
    });
  };
  mat(g, 'deck', P.base);
  if (P.deck === 'across') {
    const n = Math.max(1, Math.round(span / pitch)),
      p = span / n;
    const split = P.W > 3.2;
    for (let i = 0; i < n; i++) {
      const u = u0 + (i + 0.5) * p,
        w = p - P.gap * R.range(0.6, 1.7),
        ej = P.fascia ? 0.008 : 0.012 + 0.03 * clamp((P.age - 0.4) * 2);
      let e0 = -hw - P.over + R.jit(ej),
        e1 = hw + P.over + R.jit(ej);
      const sk = R.jit(0.012) * lerp(0.4, 1, clamp((P.age - 0.5) * 2.5));
      if (!split && (P.holes > 0 || u > P.open) && i > 1 && i < n - 1) {
        const h = hash1(i, P.seed + 91),
          h2 = hash1(i, P.seed + 92),
          cl = noise2(u * 0.8, P.seed % 40);
        if (u > P.open) {
          if (h < 0.25 + 0.6 * cl) continue;
          if (h2 < 0.3) e0 = P.joists[1] !== undefined && P.joists.length > 2 ? P.joists[1] - 0.05 : e0;
          else if (h2 > 0.75 && P.joists.length > 2) e1 = P.joists[P.joists.length - 2] + 0.05;
        } else if (h < P.holes) continue;
      }
      if (split) {
        const j = P.joists[1 + Math.floor(R() * Math.max(1, P.joists.length - 2))] ?? 0;
        const jj =
          P.joists[
            clamp(Math.round(((P.joists.length - 1) * ((i % 3) + 1)) / 4 + R.int(-1, 1)), 1, P.joists.length - 2)
          ] ?? j;
        plank(u + sk, e0, u, jj - 0.004, w, plankLook(P, u, -hw / 2, R), { caps: 3 });
        plank(u, jj + 0.004, u - sk, e1, w, plankLook(P, u, hw / 2, R), { caps: 1 });
      } else plank(u + sk, e0, u - sk, e1, w, plankLook(P, u, 0, R));
    }
  } else {
    const n = Math.max(2, Math.round(P.W / pitch)),
      p = P.W / n;
    const J = P.joists;
    if (P.deck === 'bays') {
      const cw = P.looked ? 0.24 : 0.16,
        nc = cw > 0.2 ? 2 : 1;
      for (let i = 0; i <= P.nB; i++) {
        const uc = clamp(P.bU[i], u0 + cw / 2, u1 - cw / 2);
        for (let k = 0; k < nc; k++) {
          const look = plankLook(P, uc, 0, R),
            d = P.delAt(uc - 0.2);
          look.col = tint(P.base, d.k * P.seamK * (0.96 + 0.08 * hash1(i * 3 + k, P.seed)), d.warm);
          look.fresh = false;
          const uk = uc - cw / 2 + ((k + 0.5) * cw) / nc;
          plank(uk, -hw, uk, hw, cw / nc - 0.008, look, { gap: 0.008 });
        }
      }
      for (let i = 0; i < P.nB; i++) {
        const a = (i === 0 ? u0 + cw : P.bU[i] + cw / 2) + 0.006,
          b = (i === P.nB - 1 ? u1 - cw : P.bU[i + 1] - cw / 2) - 0.006;
        for (let k = 0; k < n; k++) {
          const v = -hw + (k + 0.5) * p,
            w = p - P.gap * R.range(0.6, 1.4);
          const look = plankLook(P, (a + b) / 2, v, R);
          if (b - a > 4.2 && R() < 0.5) {
            const mids = J.filter((j) => j > a + 1 && j < b - 1);
            if (mids.length) {
              const j = R.pick(mids);
              plank(a, v, j - 0.004, v, w, look, { caps: 0 });
              plank(j + 0.004, v, b, v, w, plankLook(P, (j + b) / 2, v, R), { caps: 0 });
              continue;
            }
          }
          plank(a + R() * 0.006, v, b - R() * 0.006, v, w, look, { caps: 0 });
        }
      }
    } else {
      let prev = -9;
      for (let k = 0; k < n; k++) {
        const v = -hw + (k + 0.5) * p,
          w = p - P.gap * R.range(0.6, 1.4);
        let a = u0 + R() * 0.02,
          first = true;
        const maxL = R.pick([3.6, 4.2, 4.8]);
        while (a < u1 - 0.01) {
          let target = a + (first ? R.range(1.2, maxL) : maxL * R.range(0.7, 1));
          let b = u1 - R() * 0.02;
          if (target < u1 - 1.0) {
            let best = null;
            for (const j of J) if (j > a + 1.0 && j <= target + 0.3 && Math.abs(j - prev) > 0.5) best = j;
            if (best === null)
              for (const j of J)
                if (j > a + 0.8 && j < u1 - 0.8) {
                  best = j;
                  break;
                }
            if (best !== null) b = best;
          }
          const last = b > u1 - 0.1;
          plank(a + (first ? 0 : 0.004), v, last ? b : b - 0.004, v, w, plankLook(P, (a + b) / 2, v, R), {
            caps: first && last ? 2 : first ? 3 : last ? 1 : 0,
          });
          prev = b;
          a = b;
          first = false;
          if (last) break;
        }
      }
    }
  }
  g.wear = 0;
  g.ao = 1;
  g.panel = 0;
  g.mode = 0;
  if (lod === 1) {
    mat(g, 'wood', [0.04, 0.038, 0.035], { age: 1, ao: 0.4, seed: 0.5 });
    const us = stations(u0, Math.min(u1, P.open), 0.01, 4);
    for (let i = 0; i < us.length - 1; i++) {
      const a = us[i],
        b = us[i + 1];
      if (P.covered((a + b) / 2, 0, -0.2)) continue;
      const ka = P.hwAt(a),
        kb = P.hwAt(b);
      face(g, [pt(a, -ka, -0.03), pt(a, ka, -0.03), pt(b, kb, -0.03), pt(b, -kb, -0.03)], [0, 1, 0]);
    }
    if (P.hatch) {
      const { u, v, a } = P.hatch;
      mat(g, 'wood', HATCH, { age: 0.9, seed: 0.6 });
      face(
        g,
        [pt(u - a, v - a, 0.045), pt(u - a, v + a, 0.045), pt(u + a, v + a, 0.045), pt(u + a, v - a, 0.045)],
        [0, 1, 0],
      );
    }
    return;
  }
  if (P.hatch) {
    const { u, v, a } = P.hatch,
      n = 7;
    for (let i = 0; i < n; i++) {
      const vv = v - a + ((i + 0.5) * 2 * a) / n;
      mat(g, 'wood', tint(HATCH, R.range(0.7, 1.4)), { age: 0.9, seed: R() });
      beam(g, pt(u - a + 0.06, vv, 0.014), pt(u + a - 0.06, vv, 0.014), (2 * a) / n - 0.02, 0.03, [0, 1, 0], {
        bev: 0.005,
        bottom: false,
        caps: 0,
      });
    }
    mat(g, 'wood', [0.05, 0.045, 0.04], { age: 1, ao: 0.6 });
    face(
      g,
      [pt(u - a, v - a, 0.018), pt(u - a, v + a, 0.018), pt(u + a, v + a, 0.018), pt(u + a, v - a, 0.018)],
      [0, 1, 0],
    );
    mat(g, 'wood', tint(P.base, 0.45 * P.delAt(u).k), { age: 0.9, seed: 0.4 });
    for (const s of [-1, 1]) {
      beam(g, pt(u + s * a, v - a - 0.04, 0.02), pt(u + s * a, v + a + 0.04, 0.02), 0.08, 0.035, [0, 1, 0], {
        bottom: false,
      });
      beam(g, pt(u - a, v + s * a, 0.02), pt(u + a, v + s * a, 0.02), 0.08, 0.035, [0, 1, 0], {
        bottom: false,
        caps: 0,
      });
    }
    ring(g, pt(u + a * 0.5, v, 0.03), 0, { R: 0.05 });
  }
}

function heavy(g, P, R, k = 1) {
  mat(g, 'wood', tint(mix3(P.side, [0.13, 0.105, 0.08], 0.4), 0.75 * k * R.range(0.8, 1.2)), {
    age: clamp(P.age * 0.9 + R.jit(0.1)),
    seed: R(),
    ao: 0.85,
  });
}

function buildFrame(g, P, Q) {
  const R = rngFor(P.seed, 4),
    lod = g.lod,
    { u0, u1, hw, th, span } = P;
  const X = (u) => u - P.L / 2;
  const pt = (u, v, dy = 0) => [X(u), P.Y(u, v) + dy, v];
  const nSeg = Math.max(1, Math.ceil(span / (lod === 2 ? (P.lifted ? 3 : 6) : lod ? (P.lifted ? 2 : 4) : 2.5)));
  const run = (v, dy, w, d, o = {}) => {
    let a = u0 + (o.inset || 0),
      b = u1 - (o.inset || 0);
    if (P.taper) while (a < b && Math.abs(v) > P.hwAt(a) + 0.02) a += 0.05;
    if (P.winners.length) {
      while (a < b && P.covered(a, v)) a += 0.1;
      while (b > a && P.covered(b, v)) b -= 0.1;
    }
    if (b - a < 0.3) return;
    const cuts = [a];
    if (lod === 0) for (let u = a + R.range(2.5, 4.5); u < b - 1.5; u += R.range(3.5, 5)) cuts.push(u);
    else for (let i = 1; i < nSeg; i++) cuts.push(lerp(a, b, i / nSeg));
    cuts.push(b);
    for (let i = 0; i < cuts.length - 1; i++) {
      const s = cuts[i] + (lod ? 0 : 0.003),
        e = cuts[i + 1] - (lod ? 0 : 0.003);
      if (o.skip && o.skip((s + e) / 2)) continue;
      if (o.look) o.look();
      else heavy(g, P, R, o.k || 1);
      beam(g, pt(s, v, dy), pt(e, v, dy), w, d, [0, 1, 0], {
        n: clamp(Math.round((e - s) / 1.5), 1, 4),
        path: (f) => pt(lerp(s, e, f), v, dy),
        bev: Q.bev ? 0.008 : 0,
        flat: true,
        caps: lod ? 0 : 2,
        skip: o.faces,
        bottom: lod < 2,
      });
    }
  };
  const fd = P.frameD;
  if (P.slip)
    for (const s of [-1, 1]) {
      heavy(g, P, R, 1.25);
      const v = s * hw * 0.72,
        a = pt(u1 - 0.6, v, -th - 0.09),
        ue = u1 + P.slip + (s > 0 ? 0.1 : -0.05);
      const b = [X(ue), P.slipLevel ? a[1] - 0.03 : Math.min(a[1] - 0.05, Math.max(P.G(ue, v), -0.3) + 0.12), v];
      beam(g, a, b, 0.12, 0.17, [0, 1, 0], { bev: 0.012, flat: true });
      if (P.slipLevel && lod < 2) {
        const c = vlerp(a, b, 0.85);
        if (s > 0)
          beam(
            g,
            [c[0] + 0.08, c[1] - 0.16, -hw * 0.85],
            [c[0] + 0.08, c[1] - 0.16, hw * 0.85],
            0.06,
            0.14,
            [0, 1, 0],
            { bev: 0.008, flat: true },
          );
      }
      {
        const c = vlerp(a, b, 0.85),
          gy = P.G(c[0] + P.L / 2, v);
        if (c[1] - gy > 0.2) beam(g, [c[0], gy - 0.2, v], [c[0], c[1] - 0.05, v], 0.1, 0.1, [1, 0, 0], { caps: 0 });
      }
    }
  if (lod === 2) {
    const d2 = P.fascia ? Math.min(fd, 0.24) : fd,
      e2 = hw + 0.01;
    mat(g, 'wood', tint(P.side, 0.95, 0.03), { age: P.age, seed: 0.42, ao: 0.95 });
    const cuts = [];
    if (P.taper) cuts.push(u0);
    for (let i = 0; i <= nSeg; i++) cuts.push(lerp(u0 + P.taper, u1, i / nSeg));
    for (let i = 0; i < cuts.length - 1; i++) {
      const a = cuts[i],
        b = cuts[i + 1],
        ka = P.hwAt(a) + 0.01,
        kb = P.hwAt(b) + 0.01;
      for (const s of [-1, 1])
        face(
          g,
          [pt(a, s * ka, -d2), pt(b, s * kb, -d2), pt(b, s * kb, 0.03), pt(a, s * ka, 0.03)],
          [0, 0, s],
          [
            [a, 0],
            [b, 0],
            [b, d2],
            [a, d2],
          ],
        );
      face(g, [pt(a, -ka, -d2), pt(b, -kb, -d2), pt(b, kb, -d2), pt(a, ka, -d2)], [0, -1, 0]);
    }
    for (const [u, s] of [
      [u0, -1],
      [u1, 1],
    ]) {
      const k = P.hwAt(u) + (e2 - hw);
      face(g, [pt(u, -k, -d2), pt(u, k, -d2), pt(u, k, 0.03), pt(u, -k, 0.03)], [s, 0, 0]);
    }
    return;
  }
  const sideLook = () => {
    mat(g, 'wood', tint(P.side, R.range(0.72, 1.0), 0.03), { age: P.age, seed: R(), ao: 0.95 });
  };
  if (P.fascia || lod === 1) {
    const d = P.fascia ? Math.min(fd, 0.24) : fd;
    for (const s of [-1, 1])
      run(s * (hw - 0.012 + (lod ? 0 : 0.03)), -d / 2 - (lod ? -0.004 : 0.004), 0.035, d, {
        look: sideLook,
        faces: lod ? 't' : '',
        skip: lod ? null : (u) => !!P.touch(u, s * (hw + 0.1), 0.05),
      });
    for (const e of [P.root, P.head])
      if (!e.joined) {
        sideLook();
        const k = P.hwAt(e.u);
        beam(
          g,
          pt(e.u + e.s * 0.015, -k - 0.03, -d / 2 - 0.004),
          pt(e.u + e.s * 0.015, k + 0.03, -d / 2 - 0.004),
          0.035,
          d,
          [0, 1, 0],
          { bev: 0.006 },
        );
      }
    if (P.taper)
      for (const s of [-1, 1]) {
        sideLook();
        beam(g, pt(u0, s * P.hwAt(u0), -d / 2 - 0.004), pt(u0 + P.taper, s * hw, -d / 2 - 0.004), 0.035, d, [0, 1, 0], {
          bev: 0.006,
        });
      }
  }
  if (P.fender && lod === 0)
    for (const s of [-1, 1])
      run(s * (hw + 0.06), -0.13, 0.05, 0.1, {
        look: sideLook,
        inset: 0.3 + P.taper * 0.0,
        skip: (u) => !!P.touch(u, s * (hw + 0.3), 0.3),
      });
  if (lod === 1) {
    heavy(g, P, R, 0.7);
    if (P.open < 1e8)
      for (const v of P.joists)
        beam(g, pt(P.open - 0.2, v, -th - 0.09), pt(u1, v, -th - 0.09), 0.07, 0.17, [0, 1, 0], {
          caps: 0,
          bottom: false,
        });
    const ue = Math.min(u1, P.open);
    for (let i = 0; i < nSeg; i++) {
      const a = lerp(u0 + P.taper, ue, i / nSeg),
        b = lerp(u0 + P.taper, ue, (i + 1) / nSeg);
      face(g, [pt(a, -hw, -fd * 0.8), pt(b, -hw, -fd * 0.8), pt(b, hw, -fd * 0.8), pt(a, hw, -fd * 0.8)], [0, -1, 0]);
    }
    return;
  }
  const jd = P.joistD,
    jw = 0.05;
  if (P.deck === 'across') {
    P.joists.forEach((v, i) => {
      const outer = i === 0 || i === P.joists.length - 1;
      if (outer && P.fascia) return;
      const seen = P.open < 1e8 || P.holes > 0;
      if (!outer && !Q.inner && !seen) return;
      run(v, -th - jd / 2 - 0.004, outer ? 0.07 : jw, jd, {
        faces: seen ? '' : 't',
        inset: 0.02,
        k: outer ? 1.2 : 0.9,
      });
    });
  } else {
    for (const u of P.joists) {
      if (P.covered(u, 0)) continue;
      if (!Q.inner && Math.round((u - P.j0) / 0.6) % 2) continue;
      heavy(g, P, R, 0.9);
      beam(
        g,
        pt(u, -P.hwAt(u) + 0.01, -th - jd / 2 - 0.004),
        pt(u, P.hwAt(u) - 0.01, -th - jd / 2 - 0.004),
        jw,
        jd,
        [0, 1, 0],
        { bev: 0, caps: 0, skip: 't' },
      );
    }
    for (const v of P.stringers) run(v, -th - jd - P.strD / 2, 0.1, P.strD, { inset: 0.03, k: 1.1 });
  }
}

function bed(P, u, v) {
  return Math.max(P.G(u, v), -7) - 0.3;
}

function crib(g, P, Q, ua, ub, va, vb, top, R, o = {}) {
  const lod = g.lod,
    X = (u) => u - P.L / 2;
  let lo = 1e9;
  for (const u of [ua, ub, (ua + ub) / 2]) for (const v of [va, vb]) lo = Math.min(lo, bed(P, u, v));
  lo = Math.max(lo, -5);
  if (top - lo < 0.35) return;
  const r = 0.105,
    course = 0.235;
  const sides = o.sides || [1, 1, 1, 1];
  const coreTop = top - 0.12,
    ins = 0.3;
  const cu = (ua + ub) / 2,
    cv = (va + vb) / 2;
  if (lod >= 1) {
    const b = Math.max(lo, -1.2);
    if (lod === 2) {
      mat(g, 'wood', tint(mix3(WOOD.grey, WOOD.brown, 0.5), 0.7), { age: 0.95, ao: 0.85, seed: 0.37 });
      g.bx(X(ua), b, va, X(ub), top, vb, { skip: 'y', grain: 0 });
      g.ext = 0;
      return;
    }
    mat(g, 'masonry', [0.13, 0.12, 0.11], { age: 0.8, ao: 0.7, seed: R() });
    g.bx(X(ua) + 0.1, b, va + 0.1, X(ub) - 0.1, top, vb - 0.1, { keepUV: true, skip: 'y' });
    if (lod === 1) {
      for (let y = top - r; y > Math.max(lo, -0.2); y -= course) {
        mat(g, 'wood', tint(mix3(WOOD.grey, WOOD.brown, 0.3 + R() * 0.5), R.range(0.5, 0.8)), {
          age: 0.95,
          seed: R(),
          ao: 0.9,
        });
        const h2 = 0.095,
          o2 = -0.005;
        if (sides[0]) g.bx(X(ua) - 0.14, y - h2, va + o2, X(ub) + 0.14, y + h2, va + 0.2, { skip: 'yZ', grain: 0 });
        if (sides[1]) g.bx(X(ua) - 0.14, y - h2, vb - 0.2, X(ub) + 0.14, y + h2, vb - o2, { skip: 'yz', grain: 0 });
        if (sides[3])
          g.bx(X(ub) - 0.2, y - course / 2 - h2, va - 0.15, X(ub) - o2, y - course / 2 + h2, vb + 0.15, {
            skip: 'yx',
            grain: 2,
          });
        if (sides[2])
          g.bx(X(ua) + o2, y - course / 2 - h2, va - 0.15, X(ua) + 0.2, y - course / 2 + h2, vb + 0.15, {
            skip: 'yX',
            grain: 2,
          });
      }
    }
    return;
  }
  mat(g, 'masonry', [0.13, 0.125, 0.12], { age: 0.5, ao: 0.6 });
  g.bx(X(ua) + ins, lo, va + ins, X(ub) - ins, coreTop, vb - ins, { skip: 'y', keepUV: true });
  const vis = Math.max(lo, -0.7);
  if (lo < vis - 0.1) {
    mat(g, 'wood', [0.06, 0.055, 0.05], { ao: 0.6, age: 1 });
    g.bx(X(ua) + 0.03, lo, va + 0.03, X(ub) - 0.03, vis + 0.05, vb - 0.03, { skip: 'yY' });
  }
  const nC = Math.ceil((top - vis) / course);
  const ties = [];
  const nt = Math.max(1, Math.round((ub - ua) / 1.8));
  for (let i = 0; i <= nt; i++) ties.push(lerp(ua + 0.1, ub - 0.1, i / nt));
  const logLook = () => {
    mat(g, 'wood', tint(mix3(WOOD.grey, WOOD.brown, 0.3 + R() * 0.5), R.range(0.5, 0.82)), {
      age: 0.95,
      seed: R(),
      ao: 0.9,
      param: R() < 0.25 ? 0.3 : 0,
    });
  };
  const member = P.squared
    ? (a, b, r0, r1, o) =>
        beam(g, a, b, r0 * 1.7, r0 * 1.8, [0, 1, 0], {
          all: true,
          bev: 0.025,
          n: o.n,
          bow: -0.012,
          twist: 0.04,
          caps: o.caps ?? 2,
          endgrain: true,
        })
    : (a, b, r0, r1, o) => log(g, a, b, r0, r1, o);
  const seg = Q.seg8;
  for (let c = 0; c < nC; c++) {
    const y = top - r - c * course;
    for (const [k, v] of [
      [0, va + r],
      [1, vb - r],
    ])
      if (sides[k]) {
        logLook();
        const e0 = R.range(0.08, 0.2),
          e1 = R.range(0.08, 0.2),
          rr = r * R.range(0.85, 1.1);
        member(
          [X(ua) - e0, y + R.jit(0.015), v + R.jit(0.015)],
          [X(ub) + e1, y + R.jit(0.015), v + R.jit(0.015)],
          rr,
          rr * 0.9,
          { seg, n: 2, bend: 0.02, wob: 0.1, endCol: [0.1, 0.088, 0.075] },
        );
      }
    for (let i = 0; i <= nt; i++) {
      const inner = i > 0 && i < nt;
      if ((i === 0 && !sides[2]) || (i === nt && !sides[3])) continue;
      const yy = y - course / 2,
        u = ties[i] + R.jit(0.02),
        rr = r * R.range(0.85, 1.05);
      logLook();
      const e0 = R.range(0.1, 0.22),
        e1 = R.range(0.1, 0.22);
      if (inner) {
        for (const [v, s] of [
          [va, -1],
          [vb, 1],
        ])
          member([X(u), yy, v - s * 0.2], [X(u), yy, v + s * e0], rr, rr, {
            seg,
            n: 1,
            caps: 1,
            endCol: [0.1, 0.088, 0.075],
          });
      } else
        member([X(u), yy + R.jit(0.01), va - e0], [X(u), yy + R.jit(0.01), vb + e1], rr, rr * 0.92, {
          seg,
          n: 2,
          bend: 0.015,
          wob: 0.1,
          endCol: [0.1, 0.088, 0.075],
        });
    }
  }
  const sp = Q.stoneSp;
  const wallStones = (len, at, yaw) => {
    for (let y = coreTop - 0.05; y > Math.max(lo + 0.2, -0.45); y -= course)
      for (let s = R() * 0.2; s < len; s += Math.max(0.3, sp) * R.range(0.7, 1.4)) {
        const [u, v] = at(s);
        if (y < P.G(u, v) - 0.1) continue;
        mat(g, 'stone', stoneCol(R, 0.75), { age: 0.4, seed: R(), ao: 0.7 });
        const k = clamp(sp * 0.36, 0.11, 0.17) * R.range(0.75, 1.15);
        stone(g, [X(u), y - 0.06 + R.jit(0.05), v], [k * 1.3, k * 0.8, Math.min(0.1, k * 0.7)], R, {
          ns: 6,
          nt: 4,
          boxy: 0.6,
          amp: 0.2,
          yaw: yaw + R.jit(0.15),
          tilt: 0.15,
          cuts: 5,
        });
      }
  };
  {
    if (sides[0]) wallStones(ub - ua - 0.6, (s) => [ua + 0.3 + s, va + 0.3], 0);
    if (sides[1]) wallStones(ub - ua - 0.6, (s) => [ua + 0.3 + s, vb - 0.3], 0);
    if (sides[2]) wallStones(vb - va - 0.6, (s) => [ua + 0.3, va + 0.3 + s], Math.PI / 2);
    if (sides[3]) wallStones(vb - va - 0.6, (s) => [ub - 0.3, va + 0.3 + s], Math.PI / 2);
  }
}

function stonePier(g, P, u, v, top, R, s = 0.22) {
  const X = u - P.L / 2,
    gy = P.G(u, v);
  if (top - gy < 0.03) return;
  if (g.lod) {
    if (g.lod === 1) {
      mat(g, 'stone', [0.2, 0.19, 0.18], { ao: 0.7 });
      g.bx(X - s, gy - 0.2, v - s, X + s, top, v + s, { skip: 'y' });
    }
    return;
  }
  let y = top;
  while (y > gy - 0.1) {
    const h = Math.min(R.range(0.14, 0.24), y - gy + 0.15);
    mat(g, 'stone', stoneCol(R), { age: 0.7, seed: R(), ao: 0.85 });
    stone(
      g,
      [X + R.jit(0.03), y - h / 2, v + R.jit(0.03)],
      [s * R.range(0.9, 1.25), h * 0.62, s * R.range(0.9, 1.2)],
      R,
      { boxy: 0.55, ns: 7, nt: 4 },
    );
    y -= h;
  }
}

function buildSupports(g, P, Q) {
  const R = rngFor(P.seed, 5),
    lod = g.lod,
    { hw, fd = P.frameD } = { hw: P.hw };
  const X = (u) => u - P.L / 2;
  const under = (u, v = 0) => P.Y(u, v) - P.frameD;
  if (P.style === 'quay') {
    let a = P.u0;
    while (a < P.u1 - 1 && under(a) - P.samp(P.gMin, a) < 0.12) a += 0.25;
    const n = Math.max(1, Math.round((P.u1 - a) / 4));
    for (let i = 0; i < n; i++) {
      const s = lerp(a, P.u1 - 0.08, i / n),
        e = lerp(a, P.u1 - 0.08, (i + 1) / n);
      if (P.covered((s + e) / 2, 0)) continue;
      crib(
        g,
        P,
        Q,
        s,
        e,
        -hw + 0.1,
        hw - 0.1,
        Math.min(under(s), under(e)) + 0.02 + (P.deck === 'across' ? 0 : P.strD * 0.8),
        rngFor(P.seed, 50 + i),
        { sides: [1, 1, i === 0 && a > P.u0 + 0.5 ? 1 : i === 0 ? 1 : 0, i === n - 1 ? 1 : 0] },
      );
    }
    for (const S of P.sup)
      if (S.u < a) for (const v of [-hw + 0.3, hw - 0.3]) stonePier(g, P, S.u, v, under(S.u, v), R);
    for (const S of P.sup)
      if (S.u >= a)
        for (const v of [-hw + 0.3, hw - 0.3])
          if (under(S.u, v) - P.G(S.u, v) < 0.1) stonePier(g, P, S.u, v, under(S.u, v), R);
    if (P.logFender && P.u1 - a > 3) {
      const s = P.moorSide,
        v = s * (hw + (P.tyres.length ? 0.3 : 0.2)),
        y = Math.max(0.3, under(P.u1 - 1) - 0.12);
      let b0 = Math.max(a + 0.3, P.u1 - 9);
      while (b0 < P.u1 - 2 && (P.blocked(b0, s) || P.G(b0, v) > 0)) b0 += 0.5;
      if (P.u1 - b0 > 2.5 && !(P.ladder && P.ladder.s === s)) {
        mat(g, 'wood', tint(mix3(WOOD.grey, WOOD.brown, 0.4), 0.75), { age: 0.95, seed: 0.71 });
        if (lod === 2) g.bx(X(b0), y - 0.08, v - 0.08, X(P.u1 - 0.1), y + 0.1, v + 0.08, { skip: 'y' });
        else
          log(g, [X(b0), y, v], [X(P.u1 - 0.1), y + 0.03, v + s * 0.02], 0.09, 0.08, {
            seg: 8,
            n: 3,
            bend: 0.02,
            wob: 0.1,
          });
        P.fenderY = y;
      }
    }
    return;
  }
  P.sup.forEach((S, i) => {
    const r = rngFor(P.seed, 100 + i);
    if (P.covered(S.u, 0, 0.2)) return;
    const top = under(S.u),
      clr = top - S.g;
    if (P.style === 'crib') {
      if (clr < 0.4) {
        const k = P.hwAt(S.u);
        for (const v of [-k + 0.3, k - 0.3]) stonePier(g, P, S.u, v, under(S.u, v), r);
        if (P.W > 3) stonePier(g, P, S.u, 0, top, r);
        return;
      }
      const hl = Math.min(P.cribL, P.bay * 0.7) / 2;
      crib(g, P, Q, S.u - hl, S.u + hl, -hw + 0.08, hw - 0.08, top + 0.01, r);
      return;
    }
    const np = P.W > 3.2 ? 3 : 2,
      vs = [];
    const tall = P.tall && i > 0 && clr > 0.5 && (i === P.nB || i % 2 === 0 || P.nB < 5);
    for (let k = 0; k < np; k++) vs.push(lerp(-hw + 0.18, hw - 0.18, k / (np - 1)));
    if (tall)
      for (const s of [-1, 1]) {
        const hh = P.tallH * r.range(0.65, 1.3),
          skip = r() < 0.15 && i !== P.nB,
          lx = r.jit(0.09),
          lz = r.range(0, 0.09);
        if (skip || P.blocked(S.u, s) || (P.ladder && P.ladder.s === s && Math.abs(P.ladder.u - S.u) < 0.6)) continue;
        const rr = P.pileR * 0.72,
          v = s * (hw + P.over + rr * 0.9),
          y = P.Y(S.u, s * hw),
          b = Math.max(bed(P, S.u, v), -6);
        mat(g, 'wood', tint(mix3(P.side, [0.13, 0.1, 0.075], 0.3), r.range(0.75, 1.15)), { age: 0.95, seed: r() });
        const A = [X(S.u) + 0.02, b, v + s * 0.05],
          B = [X(S.u) + 0.02 + lx, y + hh, v + s * lz];
        const tied = r() < 0.35,
          c = tied ? r.pick([ROPE.white, ROPE.blue, ROPE.hemp]) : null;
        if (lod === 2) {
          g.bx(A[0] - rr, Math.max(b, -0.5), v - rr, A[0] + rr, B[1], v + rr, { skip: 'y' });
          continue;
        }
        if (P.style === 'pile')
          log(g, A, B, rr * 1.1, rr * 0.9, { seg: Q.seg8, n: 3, wob: 0.08, caps: 1, endCol: [0.13, 0.12, 0.1] });
        else beam(g, A, B, rr * 1.7, rr * 1.7, [1, 0, 0], { all: true, bev: 0.012, caps: 1, endgrain: true });
        const tp = vlerp(A, B, (y + hh * 0.6 - b) / (B[1] - b));
        g.anchor('moor', tp, [0, 0, s]);
        if (lod === 0) {
          if (Q.bolts) bolt(g, [tp[0], y - 0.13, v + s * (rr + 0.01)], [0, 0, s]);
          if (tied) {
            const pts = [];
            for (let q = 0; q <= 18; q++) {
              const a = (q / 8) * TAU;
              pts.push([tp[0] + Math.cos(a) * (rr + 0.015), tp[1] + q * 0.003, tp[2] + Math.sin(a) * (rr + 0.015)]);
            }
            rope(g, pts, 0.01, c, { seg: 4 });
            const e = pts[18];
            rope(
              g,
              spline(
                [
                  e,
                  [e[0] + 0.04, e[1] - 0.3, e[2] + s * 0.05],
                  [e[0] + 0.1, 0.2, e[2] + s * 0.15],
                  [e[0] + 0.3, -0.05, e[2] + s * 0.5],
                ],
                8,
              ),
              0.01,
              c,
              { seg: 4 },
            );
          }
        }
      }
    if (clr < 0.3) {
      for (const v of vs) stonePier(g, P, S.u, v, under(S.u, v), r, 0.18);
      return;
    }
    const capD = 0.17;
    if (lod === 2) {
      if (i % (P.nB > 10 ? 2 : 1) && i !== P.nB) return;
      heavy(g, P, r, 0.9);
      for (const v of [vs[0], vs[np - 1]]) {
        const b = Math.max(bed(P, S.u, v), -1);
        g.bx(X(S.u) - 0.09, b, v - 0.09, X(S.u) + 0.09, top + 0.05, v + 0.09, { skip: 'yY' });
      }
      return;
    }
    heavy(g, P, r, 1.1);
    const pr = P.pileR;
    const capY = top - capD / 2;
    if (P.style === 'pile') {
      for (const s of [-1, 1]) {
        beam(
          g,
          [X(S.u) + s * (pr + 0.03), capY + 0.02 - (P.Y(S.u, 0) - P.Y(S.u, -hw)), v0(hw)],
          [X(S.u) + s * (pr + 0.03), capY + 0.02 - (P.Y(S.u, 0) - P.Y(S.u, hw)), hw - 0.02],
          0.06,
          capD,
          [0, 1, 0],
          { bev: 0.008, skip: lod ? 't' : '' },
        );
      }
    } else
      beam(g, [X(S.u), capY + 0.02, -hw + 0.03], [X(S.u), capY + 0.02, hw - 0.03], 0.12, capD, [0, 1, 0], {
        bev: 0.01,
      });
    const feet = [];
    for (const v of vs) {
      const gy = P.G(S.u, v),
        b = bed(P, S.u, v);
      const lean = [r.jit(0.06) * (0.5 + P.age), r.jit(0.06) * (0.5 + P.age)];
      const onRock = gy > -0.15;
      if (P.style === 'pile' && !onRock) {
        const rr = pr * r.range(0.88, 1.12),
          tp = top - 0.01;
        mat(g, 'wood', tint(mix3(WOOD.dark, WOOD.grey, r() * 0.6), r.range(0.65, 1.0), 0.04), {
          age: 0.9,
          seed: r(),
          param: r() < 0.4 ? 0.35 : 0,
        });
        const A = [X(S.u) + lean[0] * 2, b, v + lean[1] * 2],
          B = [X(S.u), tp, v];
        const fw = clamp((0.05 - b) / (tp - b));
        const fs = [0, Math.max(0.01, fw - 0.5 / (tp - b)), fw, Math.min(0.99, fw + 0.35 / (tp - b)), 1].filter(
          (f, k, a) => k === 0 || f > a[k - 1] + 0.005,
        );
        log(g, A, B, rr * 1.05, rr * 0.92, {
          seg: Q.seg8 + 1,
          fs,
          wob: 0.08,
          caps: 1,
          rf: (f) => 1 - 0.14 * P.age * Math.exp(-Math.pow(((f - fw) * (tp - b)) / 0.25, 2)),
          fn: (f, c) => {
            g.ao = lerp(1, 0.7, smooth(tp - 0.4, tp, c[1]));
          },
        });
        if (lod === 0 && Q.bolts)
          for (const s of [-1, 1]) bolt(g, [X(S.u) + s * (pr + 0.06), capY + 0.02, v], [s, 0, 0]);
        feet.push([X(S.u), Math.max(b, -0.3), v]);
      } else {
        const w = 0.1 + 0.03 * P.big,
          yb = onRock ? gy + 0.08 : b;
        const splay = P.style === 'trestle' ? Math.sign(v) * Math.min(0.25, (top - yb) * 0.12) : 0;
        heavy(g, P, r, 1.05);
        const A = [X(S.u) + lean[0], yb, v + splay + lean[1]],
          B = [X(S.u), capY - capD / 2 + 0.03, v];
        beam(g, A, B, w, w, [1, 0, 0], { all: true, bev: 0.012, caps: 0 });
        if (onRock && lod === 0) {
          const rs = rngFor(P.seed, 700 + i * 3 + vs.indexOf(v));
          mat(g, 'stone', stoneCol(rs), { age: 0.7, seed: rs() });
          stone(g, [A[0], gy - 0.02, A[2]], [0.2, 0.12, 0.18], rs, { boxy: 0.6, ns: 7, nt: 4 });
          mat(g, 'iron', [0.05, 0.05, 0.05], { age: 0.6 });
          g.bx(A[0] - w / 2 - 0.008, yb - 0.02, A[2] - 0.025, A[0] + w / 2 + 0.008, yb + 0.12, A[2] + 0.025, {
            skip: 'yY',
          });
        }
        feet.push([A[0], Math.max(yb, -0.3), A[2]]);
      }
    }
    if (P.brace && clr > 0.8 && lod < 2) {
      const xo = X(S.u) + (P.style === 'pile' ? pr + 0.085 : 0.09);
      for (let k = 0; k < np - 1; k++) {
        const a = feet[k],
          b = feet[k + 1],
          yb = Math.max(a[1], b[1], -0.25) + 0.1,
          yt = capY - 0.15;
        if (yt - yb < 0.4) continue;
        heavy(g, P, r, 1.15);
        beam(g, [xo, yb, a[2]], [xo, yt, b[2]], 0.12, 0.045, [1, 0, 0], { bev: 0.006, caps: lod ? 0 : 2 });
        if (P.style === 'pile' || i % 2)
          beam(g, [X(S.u) - (xo - X(S.u)), yb, b[2]], [X(S.u) - (xo - X(S.u)), yt, a[2]], 0.12, 0.045, [1, 0, 0], {
            bev: 0.006,
            caps: lod ? 0 : 2,
          });
      }
    }
  });
}
const v0 = (hw) => -hw + 0.02;

function buildEnd(g, P, Q, e, k) {
  if (e.joined || (k === 1 && P.slip)) return;
  const R = rngFor(P.seed, 6 + k),
    lod = g.lod,
    hw = P.hwAt(e.u + (k ? 0 : 0.3)),
    X = (u) => u - P.L / 2;
  const y = P.Y(e.u, 0),
    drop = y - e.gOut;
  const isRoot = k === 0;
  if (e.water && !(isRoot && e.gOut > -0.6 && e.g > -0.4)) {
    if (!isRoot || e.gOut < -0.6) return;
  }
  const ab = Math.min(1.2, P.span / 3);
  const ua = e.s < 0 ? e.u + 0.02 : e.u - ab,
    ub = e.s < 0 ? e.u + ab : e.u - 0.02;
  const top = y - P.th - 0.02;
  let lo = 1e9;
  for (const u of [ua, ub]) for (const v of [-hw, 0, hw]) lo = Math.min(lo, P.G(u, v));
  if (isRoot && top - lo > 0.12 && (P.style !== 'quay' || y - P.frameD - P.samp(P.gMin, e.u) < 0.12)) {
    const bot = Math.max(lo, -3) - 0.3;
    if (P.abut === 'concrete') {
      mat(g, 'concrete', [0.27, 0.26, 0.24], { age: 0.8, seed: R(), wear: 0.3 });
      g.bx(X(ua), bot, -hw + 0.02, X(ub), top, hw - 0.02, { skip: 'y' });
    } else {
      mat(g, lod ? 'masonry' : 'stone', lod ? [0.2, 0.19, 0.18] : [0.07, 0.065, 0.06], {
        age: 0.7,
        ao: lod ? 0.9 : 0.5,
        seed: R(),
      });
      const i = lod ? 0.02 : 0.12;
      g.bx(X(ua) + i, bot, -hw + i, X(ub) - i, top, hw - i, { keepUV: true, skip: 'y' });
      if (!lod) {
        const wall = (len, at, yaw) => {
          for (let yy = top; yy > Math.max(bot, -0.8);) {
            const ch = R.range(0.16, 0.26);
            for (let s = -R() * 0.15; s < len;) {
              const l = R.range(0.3, 0.55),
                c = clamp(s + l / 2, 0.1, len - 0.1);
              s += l;
              const [u, v] = at(c);
              if (yy < P.G(u, v) - 0.05) continue;
              mat(g, 'stone', stoneCol(R), { age: 0.7, seed: R(), ao: 0.9 });
              stone(g, [X(u), yy - ch / 2, v], [l * 0.56, ch * 0.6, 0.2], R, {
                yaw: yaw + R.jit(0.15),
                boxy: 0.55,
                ns: 7,
                nt: 4,
                amp: 0.15,
              });
            }
            yy -= ch;
          }
        };
        wall(ab, (s) => [ua + s, -hw + 0.14], 0);
        wall(ab, (s) => [ua + s, hw - 0.14], 0);
        wall(2 * hw, (s) => [e.s < 0 ? ua + 0.14 : ub - 0.14, -hw + s], Math.PI / 2);
      }
    }
  }
  if (drop > 0.22 && e.gOut > -0.1 && (isRoot || !e.water)) {
    const sw = Math.min(2 * hw, isRoot ? Math.max(1.2, Math.min(P.W, 2.4)) : 1.2) / 2;
    const n = clamp(Math.round(drop / 0.19), 1, 8),
      rh = drop / n,
      tr = 0.3;
    const look = () => mat(g, 'deck', tint(P.base, P.delAt(e.u).k * R.range(0.85, 1.05)), { age: P.age, seed: R() });
    if (n >= 2 && P.ramp && drop < 0.9) {
      const gw = Math.min(sw, 0.6),
        run = clamp(drop * 3.2, 1.2, 3),
        ue = e.u + e.s * run;
      const ye = Math.max(P.G(ue, 0), P.G(ue, gw), P.G(ue, -gw)) + 0.04;
      const A = (v) => [X(e.u - e.s * 0.05), y - 0.01, v],
        B = (v) => [X(ue), ye, v];
      const nb = lod ? 1 : 6;
      for (let i = 0; i < nb; i++) {
        look();
        const v = lerp(-gw, gw, (i + 0.5) / nb);
        beam(
          g,
          add(A(v), [0, -0.02, 0]),
          add(B(v + R.jit(0.005)), [e.s * R() * 0.04, -0.02, 0]),
          (2 * gw) / nb - 0.01,
          0.04,
          [0, 1, 0],
          { bev: 0.005, u0: 0.1 },
        );
      }
      if (lod === 0) {
        for (let f = 0.15; f < 0.95; f += 0.4 / run) {
          look();
          beam(
            g,
            add(vlerp(A(-gw + 0.03), B(-gw + 0.03), f), [0, 0.012, 0]),
            add(vlerp(A(gw - 0.03), B(gw - 0.03), f), [0, 0.012, 0]),
            0.045,
            0.025,
            [0, 1, 0],
            { bev: 0.005, bottom: false },
          );
        }
        for (const s of [-1, 1]) {
          heavy(g, P, R, 1.2);
          beam(g, add(A(s * (gw - 0.1)), [0, -0.1, 0]), add(B(s * (gw - 0.1)), [0, -0.1, 0]), 0.05, 0.12, [0, 1, 0], {
            bev: 0,
          });
        }
      }
    } else if (n >= 2) {
      for (let i = 1; i < n; i++) {
        const u = e.u + e.s * (i - 0.5) * tr,
          yy = y - i * rh;
        if (yy < P.G(u, 0) + 0.03) break;
        look();
        if (lod) {
          g.bx(X(u) - tr / 2, yy - 0.04, -sw, X(u) + tr / 2, yy, sw, { grain: 2, skip: 'y' });
          continue;
        }
        for (const o of [-0.075, 0.075]) {
          look();
          beam(
            g,
            [X(u) + o, yy - 0.022, -sw + R.jit(0.01)],
            [X(u) + o, yy - 0.022 + R.jit(0.004), sw + R.jit(0.01)],
            0.14,
            0.044,
            [0, 1, 0],
            { bev: 0.006, u0: 0.2 },
          );
        }
      }
      if (lod < 2)
        for (const s of [-1, 1]) {
          heavy(g, P, R, 1.2);
          const ue = e.u + e.s * (n - 0.7) * tr;
          beam(
            g,
            [X(e.u - e.s * 0.05), y - 0.14, s * (sw - 0.08)],
            [X(ue), Math.max(y - drop, P.G(ue, s * sw)) - 0.02, s * (sw - 0.08)],
            0.2,
            0.05,
            [0, 0, 1],
            { bev: 0.006 },
          );
        }
    } else if (lod < 2) {
      mat(g, 'stone', stoneCol(R), { age: 0.7, seed: R() });
      stone(g, [X(e.u + e.s * 0.3), e.gOut + drop * 0.25, 0], [0.28, drop * 0.35 + 0.08, Math.min(sw, 0.5)], R, {
        yaw: 0,
        boxy: 0.5,
      });
    }
  } else if (isRoot && lod === 0 && drop > -0.3) {
    for (let v = -hw + 0.2; v < hw - 0.1; v += R.range(0.4, 0.8)) {
      const u = e.u - 0.08,
        gy = P.G(u, v);
      if (gy > y + 0.05) continue;
      mat(g, 'stone', stoneCol(R), { age: 0.8, seed: R() });
      stone(g, [X(u), Math.min(gy, y - 0.12), v], [0.16, 0.1, R.range(0.18, 0.3)], R, {
        yaw: R.jit(0.3),
        boxy: 0.6,
        ns: 7,
        nt: 4,
      });
    }
  }
}

function ladder(g, P, Ld) {
  const lod = g.lod;
  if (lod === 2) return;
  const X = (u) => u - P.L / 2;
  const off = P.fender ? 0.09 : P.fascia ? 0.04 : P.over;
  let o, yaw;
  if (Ld.end) {
    o = [X(Ld.u) + 0.04, P.Y(Ld.u, Ld.v), Ld.v];
    yaw = Math.PI / 2;
  } else {
    o = [X(Ld.u), P.Y(Ld.u, Ld.s * P.hw), Ld.s * (P.hw + off)];
    yaw = Ld.s > 0 ? 0 : Math.PI;
  }
  const depth = o[1];
  g.at(o[0], o[1], o[2], yaw);
  const bot = -depth - 0.9,
    w = 0.22;
  if (Ld.kind === 'metal') {
    mat(g, 'metal', [0.42, 0.42, 0.42], { rough: 0.5, param: 1, age: 0.6, seed: 0.3 });
    for (const s of [-1, 1]) {
      const pts = [
        [s * w, 0, -0.35],
        [s * w, 0.55, -0.35],
        [s * w, 0.72, -0.28],
        [s * w, 0.78, -0.12],
        [s * w, 0.72, 0.04],
        [s * w, 0.55, 0.1],
        [s * w, -0.1, 0.1],
        [s * w, bot, 0.14],
      ];
      if (lod) {
        g.col = [0.4, 0.41, 0.42];
        g.param = 0.4;
      }
      g.tube(lod ? [pts[0], pts[1], pts[3], pts[5], [s * w, -depth - 0.2, 0.12]] : spline(pts, 16), lod ? 0.03 : 0.02, {
        seg: lod ? 4 : 7,
        caps: false,
      });
      if (!lod) {
        g.bx(s * w - 0.04, 0, -0.39, s * w + 0.04, 0.01, -0.31, { skip: 'y' });
        g.tube(
          [
            [s * w, -0.15, 0],
            [s * w, -0.15, 0.1],
          ],
          0.012,
          { seg: 5, caps: false },
        );
      }
    }
    for (let y = -0.25; y > bot + 0.05; y -= 0.28) {
      if (lod) {
        if (y > -depth) g.bx(-w, y - 0.025, 0.09, w, y + 0.025, 0.15, { skip: 'xXy' });
      } else {
        mat(g, 'wood', [0.13, 0.1, 0.075], { age: 0.85, seed: y * 3 + 5 });
        box(g, [0, y, 0.12], [w * 2, 0.035, 0.09], { bev: 0.008, all: true });
      }
    }
  } else {
    const R = rngFor(P.seed, 9);
    for (const s of [-1, 1]) {
      mat(g, 'wood', tint(P.side, 0.8), { age: P.age, seed: R() });
      beam(g, [s * w, bot, 0.06], [s * w, s > 0 ? 0.9 : 0.05, 0.06], 0.045, 0.1, [0, 0, 1], { bev: 0.008, all: true });
    }
    for (let y = -0.27; y > (lod ? -depth : bot + 0.05); y -= 0.3) {
      mat(g, 'wood', tint(P.side, R.range(0.7, 0.95)), { age: P.age, seed: R() });
      beam(g, [-w - 0.03, y + R.jit(0.01), 0.13], [w + 0.03, y + R.jit(0.01), 0.13], 0.09, 0.04, [0, 0, 1], {
        bev: 0.006,
      });
    }
  }
  g.pop();
}

function buildFittings(g, P, Q) {
  const lod = g.lod,
    { hw } = P,
    X = (u) => u - P.L / 2;
  const at = (u, v, dy = 0) => [X(u), P.Y(u, v) + dy, v];
  for (const b of P.bollards) {
    const R = rngFor(P.seed, 300 + Math.floor(b.u * 10)),
      p = at(b.u, b.v);
    if (b.kind === 'wood') {
      mat(g, 'wood', tint(P.side, 0.75, 0.03), { age: P.age, seed: R() });
      const h = R.range(0.4, 0.55);
      if (lod === 2) {
        g.bx(p[0] - 0.1, p[1], p[2] - 0.1, p[0] + 0.1, p[1] + h, p[2] + 0.1, { skip: 'y' });
        continue;
      }
      beam(g, [p[0], p[1] - 0.5, p[2]], [p[0] + R.jit(0.02), p[1] + h, p[2] + R.jit(0.02)], 0.19, 0.19, [1, 0, 0], {
        all: true,
        bev: 0.025,
        caps: 1,
        endgrain: true,
        endK: 0.9,
      });
      if (!lod) {
        mat(g, 'iron', [0.05, 0.05, 0.05], { age: 0.7 });
        g.bx(p[0] - 0.102, p[1] + h - 0.12, p[2] - 0.102, p[0] + 0.102, p[1] + h - 0.08, p[2] + 0.102, { skip: 'yY' });
      }
      if (R() < 0.5 && !lod) {
        const pts = [];
        for (let i = 0; i <= 30; i++) {
          const a = (i / 10) * TAU;
          pts.push([p[0] + Math.cos(a) * 0.125, p[1] + 0.18 + i * 0.003, p[2] + Math.sin(a) * 0.125]);
        }
        rope(g, pts, 0.012, ROPE.hemp);
      }
    } else {
      mat(g, 'iron', [0.04, 0.04, 0.04], { age: 0.75, seed: R() });
      g.tr(p[0], p[1], p[2]);
      lathe(
        g,
        lod === 2
          ? [
              [0.1, 0],
              [0.1, 0.3],
              [0, 0.32],
            ]
          : [
              [0.16, 0],
              [0.16, 0.03],
              [0.1, 0.05],
              [0.085, 0.24],
              [0.13, 0.27],
              [0.13, 0.31],
              [0.08, 0.34],
              [0, 0.345],
            ],
        12,
      );
      g.pop();
    }
  }
  if (P.rail) {
    const { s, a, b } = P.rail,
      R = rngFor(P.seed, 11),
      n = Math.max(1, Math.round((b - a) / 1.8)),
      v = s * (hw - 0.06);
    const tops = [];
    for (let i = 0; i <= n; i++) {
      const u = lerp(a, b, i / n),
        p = at(u, v),
        t = [p[0] + R.jit(0.02), p[1] + 0.92 + R.jit(0.02), p[2] + R.jit(0.025)];
      tops.push(t);
      mat(g, 'wood', tint(P.side, R.range(0.8, 1)), { age: P.age, seed: R() });
      if (lod === 2) {
        if (i % 2 === 0 || i === n)
          g.bx(p[0] - 0.06, p[1], p[2] - 0.06, p[0] + 0.06, t[1], p[2] + 0.06, { skip: 'yY' });
      } else beam(g, [p[0], p[1] - 0.2, p[2]], t, 0.07, 0.07, [1, 0, 0], { all: true, bev: 0.01, caps: 1 });
    }
    if (lod === 2) {
      mat(g, 'wood', tint(P.side, 0.9), { age: P.age });
      beam(g, tops[0], tops[n], 0.12, 0.1, [0, 1, 0], { caps: 0, bottom: false });
    } else
      for (let i = 0; i < n; i++) {
        mat(g, 'wood', tint(P.side, R.range(0.9, 1.1)), { age: P.age, seed: R() });
        beam(g, add(tops[i], [0, 0.02, 0]), add(tops[i + 1], [0, 0.02, 0]), 0.1, 0.04, [0, 1, 0], {
          bev: 0.008,
          n: 2,
          bow: -0.01,
        });
        if (lod < 2)
          beam(g, add(tops[i], [0, -0.45, -s * 0.05]), add(tops[i + 1], [0, -0.45, -s * 0.05]), 0.09, 0.03, [0, 0, 1], {
            bev: 0.005,
          });
      }
  }
  if (P.buoyPost) {
    const { u, s, white } = P.buoyPost,
      p = at(u, s * (hw - 0.1));
    if (lod === 2) {
      mat(g, 'wood', tint(P.side, 0.85), { age: P.age, seed: 0.37 });
      g.bx(p[0] - 0.06, p[1], p[2] - 0.06, p[0] + 0.06, p[1] + 1.55, p[2] + 0.06, { skip: 'y' });
      mat(g, 'enamel', white ? [0.5, 0.48, 0.44] : [0.5, 0.13, 0.04], { rough: 0.9, age: 0.8 });
      g.push(chain(T(p[0], p[1] + 1.05, p[2] - s * 0.15), RX(Math.PI / 2)));
      torus(g, 0.27, 0.08, 24, 6);
      g.pop();
    } else {
      mat(g, 'wood', tint(P.side, 0.85), { age: P.age, seed: 0.37 });
      beam(g, [p[0], p[1] - 0.3, p[2]], [p[0] + 0.02, p[1] + 1.55, p[2]], 0.09, 0.09, [1, 0, 0], {
        all: true,
        bev: 0.012,
        caps: 1,
      });
      beam(
        g,
        [p[0] - 0.3, p[1] + 1.15, p[2] - s * 0.06],
        [p[0] + 0.32, p[1] + 1.15, p[2] - s * 0.06],
        0.12,
        0.03,
        [0, 0, -s],
        { bev: 0.005 },
      );
      g.push(chain(T(p[0] + 0.01, p[1] + 1.05, p[2] - s * 0.15), RY(s > 0 ? Math.PI : 0), RZ(0.08)));
      lifebuoy(g, 0.27, { white });
      g.pop();
    }
  }
  if (lod === 2) {
    for (const t of P.tyres) {
      const p = at(t.u, t.s * (hw + 0.15), -0.3 + t.dy);
      mat(g, 'plain', [0.035, 0.034, 0.032], { rough: 0.9 });
      g.bx(p[0] - 0.26, p[1] - 0.26, p[2] - 0.08, p[0] + 0.26, p[1] + 0.26, p[2] + 0.08, { skip: 'y' });
    }
    for (const e of P.extras) {
      const R = rngFor(e.seed, 2),
        p = at(e.u, e.v);
      if (e.kind === 'stack') {
        const n = R.int(2, 3);
        g.at(p[0], p[1], p[2], e.yaw);
        mat(g, 'wood', tint(mix3(WOOD.grey, WOOD.dark, 0.5), 0.95, 0.04), { age: 0.7, seed: 0.4 });
        g.bx(-0.36, 0, -0.24, 0.36, n * 0.2, 0.24, { skip: 'y' });
        g.pop();
      } else if (e.kind === 'crate') {
        const c = R.pick([
          [0.1, 0.13, 0.18],
          [0.26, 0.26, 0.24],
          [0.22, 0.1, 0.08],
        ]);
        g.at(p[0], p[1], p[2], e.yaw);
        mat(g, 'enamel', c, { rough: 0.95, age: 0.9 });
        g.bx(-0.3, 0, -0.2, 0.3, 0.26, 0.2, { skip: 'y' });
        g.pop();
      } else if (e.kind === 'timbers') {
        g.at(p[0], p[1], p[2], e.yaw);
        mat(g, 'wood', [0.17, 0.16, 0.142], { age: 0.9, seed: 0.4 });
        g.bx(-1.3, 0, -0.4, 1.3, 0.24, 0.4, { skip: 'y' });
        g.bx(-1.0, 0.24, -0.25, 1.0, 0.38, 0.25, { skip: 'y' });
        g.pop();
      } else if (e.kind === 'planks') {
        g.at(p[0], p[1], p[2], R.jit(0.15));
        mat(g, 'deck', mix3([0.27, 0.21, 0.14], P.side, 0.4), { age: 0.45, seed: 0.2 });
        g.bx(-1.1, 0, -0.1, 1.1, 0.11, 0.18, { skip: 'y' });
        g.pop();
      }
    }
    return;
  }
  if (P.ladder) ladder(g, P, P.ladder);
  for (const c of P.cleats) {
    const R = rngFor(c.seed, 1),
      v = c.s * (hw - 0.12),
      p = at(c.u, v);
    let tie = add(p, [0, 0.05, 0]);
    if (P.fit === 'cleat') cleat(g, p, R.jit(0.05), 1.15, { zinc: P.zinc, wood: !P.zinc && P.age > 0.8 });
    else if (P.fit === 'ring') {
      ring(g, p, R() * TAU, { R: 0.065 });
      tie = add(p, [0, 0.02, 0]);
    } else {
      mat(g, 'wood', tint(P.side, 0.8), { age: P.age, seed: R() });
      const q = at(c.u, c.s * (hw + 0.07));
      log(g, [q[0], q[1] - 0.45, q[2]], [q[0] + R.jit(0.03), q[1] + 0.38, q[2] + c.s * 0.02], 0.065, 0.06, {
        seg: 8,
        n: 1,
        caps: 1,
      });
      tie = [q[0], q[1] + 0.25, q[2]];
      if (!lod && c.tie < 0.5) {
        const pts = [];
        for (let i = 0; i <= 20; i++) {
          const a = (i / 8) * TAU;
          pts.push([q[0] + Math.cos(a) * 0.075, q[1] + 0.22 + i * 0.003, q[2] + 0.012 * c.s + Math.sin(a) * 0.075]);
        }
        rope(g, pts, 0.01, c.rc);
      }
    }
    g.anchor('moor', tie, [0, 0, c.s]);
    if (lod) continue;
    if (c.tie < 0.3) {
      const e = at(c.u + R.jit(0.3), c.s * (hw + 0.12), 0.01),
        f = [e[0] + R.jit(0.4), -0.1, e[2] + c.s * R.range(0.2, 0.7)];
      rope(
        g,
        spline([tie, vlerp(tie, e, 0.5), e, [e[0], e[1] - 0.15, e[2] + c.s * 0.04], vlerp(e, f, 0.6), f], 12),
        0.009,
        c.rc,
      );
    } else if (c.tie < 0.5) {
      const cc = at(c.u + R.range(0.3, 0.5), c.s * (hw - 0.35));
      coil(g, cc, 0.16, R, c.rc, {
        turns: 4,
        per: 10,
        tail: tie,
        tailFree: true,
        floor: (x, z) => P.Y(x + P.L / 2, z),
      });
    }
  }
  for (const t of P.tyres) {
    const p = at(t.u, t.s * (hw + (P.fender ? 0.19 : 0.15) + (P.tall ? 0.1 : 0)), -0.3 + t.dy);
    mat(g, 'plain', [0.035, 0.034, 0.032], { rough: 0.9 });
    g.seed = (t.u * 0.37) % 1;
    g.ext = 0.3;
    g.push(chain(T(p[0], p[1], p[2]), RY(t.dy * 2), RX(Math.PI / 2 + t.dy)));
    tyre(g, 0.3, 0.19, P.harbour ? 0.6 + ((t.u * 0.61) % 1) * 0.6 : 0);
    g.pop();
    g.ext = 0;
    if (!lod) {
      const top = [p[0] + 0.03, p[1] + 0.31 - t.dy, p[2] - t.s * 0.35],
        lip = [p[0] + 0.02, p[1] + 0.32 - t.dy, p[2] - t.s * 0.12];
      rope(
        g,
        [
          top,
          lip,
          [p[0], p[1] + 0.31, p[2] + t.s * 0.06],
          [p[0], p[1] + 0.25, p[2] + t.s * 0.11],
          [p[0], p[1] + 0.17, p[2] + t.s * 0.08],
          [p[0], p[1] + 0.17, p[2] - t.s * 0.08],
          [p[0] + 0.01, p[1] + 0.25, p[2] - t.s * 0.11],
          lip,
        ],
        0.011,
        ROPE.grey,
      );
    }
  }
  for (const e of P.extras) {
    const R = rngFor(e.seed, 2),
      p = at(e.u, e.v);
    g.at(p[0], p[1], p[2], e.yaw);
    if (e.kind === 'coil')
      coil(g, [0, 0, 0], 0.2, R, R.pick([ROPE.hemp, ROPE.white, ROPE.blue]), {
        turns: 5,
        per: 11,
        tail: [0.6, 0, 0.2],
      });
    else if (e.kind === 'bucket') {
      mat(g, R() < 0.5 ? 'metal' : 'plain', R() < 0.5 ? [0.4, 0.41, 0.42] : [0.05, 0.05, 0.05], {
        rough: 0.5,
        param: 0,
        age: 0.5,
      });
      if (g.col[0] > 0.2) g.param = 1;
      lathe(
        g,
        [
          [0, 0],
          [0.11, 0],
          [0.15, 0.28],
          [0.14, 0.28],
          [0.105, 0.02],
          [0, 0.02],
        ],
        12,
      );
    } else if (e.kind === 'buoy') {
      mat(
        g,
        'enamel',
        R.pick([
          [0.46, 0.14, 0.05],
          [0.46, 0.44, 0.39],
          [0.4, 0.08, 0.06],
        ]),
        { rough: 0.95, age: 0.9 },
      );
      g.push(chain(T(0, 0.13, 0), RZ(Math.PI / 2 - 0.15)));
      lathe(
        g,
        [
          [0, -0.25],
          [0.04, -0.22],
          [0.12, -0.1],
          [0.14, 0],
          [0.12, 0.1],
          [0.04, 0.22],
          [0, 0.25],
        ],
        10,
      );
      g.pop();
      if (!lod)
        rope(
          g,
          [
            [0.25, 0.17, 0],
            [0.4, 0.02, 0.05],
            [0.6, 0.01, 0.2],
            [0.7, 0.01, 0.4],
          ],
          0.008,
          ROPE.white,
        );
    } else if (e.kind === 'crate') {
      const c = R.pick([
        [0.1, 0.13, 0.18],
        [0.26, 0.26, 0.24],
        [0.22, 0.1, 0.08],
      ]);
      mat(g, 'enamel', c, { rough: 0.95, age: 0.9 });
      const hx = 0.3,
        hz = 0.2,
        h = 0.26,
        t = 0.015;
      if (lod) {
        g.bx(-hx, 0, -hz, hx, h, hz, { skip: 'y' });
        g.pop();
        continue;
      }
      g.bx(-hx, 0, -hz, hx, 0.02, hz, { skip: 'y' });
      g.bx(-hx, 0, -hz, hx, h, -hz + t);
      g.bx(-hx, 0, hz - t, hx, h, hz);
      g.bx(-hx, 0, -hz, -hx + t, h, hz);
      g.bx(hx - t, 0, -hz, hx, h, hz);
      if (!lod) {
        g.ao = 0.6;
        g.bx(-hx + t, 0.02, -hz + t, hx - t, 0.025, hz - t, { skip: 'y' });
        g.ao = 1;
      }
    } else if (e.kind === 'stack') {
      const n = R.int(2, 3);
      for (let i = 0; i < n; i++) {
        g.push(chain(T(R.jit(0.04), i * 0.2, R.jit(0.03)), RY(R.jit(0.15))));
        const bc = tint(R() < 0.5 ? WOOD.grey : WOOD.dark, R.range(0.8, 1.15), 0.04),
          top = i === n - 1;
        mat(g, 'wood', bc, { age: 0.7, seed: R() });
        if (lod) {
          g.bx(-0.36, 0, -0.24, 0.36, 0.195, 0.24, { skip: 'y' });
          g.pop();
          continue;
        }
        const slat = (a, b, w, t, up, o = {}) => {
          g.seed = R();
          g.col = scale3(bc, R.range(0.85, 1.12));
          beam(g, a, b, w, t, up, { bev: 0.003, flat: true, bottom: top, ...o });
        };
        const hx = 0.36,
          hz = 0.24;
        if (!top) {
          g.ao = 0.5;
          g.col = scale3(bc, 0.6);
          g.bx(-hx + 0.02, 0, -hz + 0.02, hx - 0.02, 0.19, hz - 0.02, { skip: 'y' });
          g.ao = 1;
        } else
          for (let k = 0; k < 4; k++) {
            g.ao = 0.7;
            const z = -hz + 0.02 + (k + 0.5) * 0.11;
            slat([-hx + 0.03, 0.012, z], [hx - 0.03, 0.012, z], 0.104, 0.016, [0, 1, 0], { bottom: false, caps: 0 });
          }
        g.ao = 1;
        for (const s of [-1, 1]) {
          for (const y of [0.055, 0.15])
            slat([-hx, y, s * (hz - 0.01)], [hx, y, s * (hz - 0.01)], 0.085, 0.018, [0, 0, s]);
          slat([s * (hx - 0.012), 0.07, -hz + 0.02], [s * (hx - 0.012), 0.07, hz - 0.02], 0.12, 0.022, [s, 0, 0]);
          slat([s * (hx - 0.012), 0.18, -hz + 0.02], [s * (hx - 0.012), 0.18, hz - 0.02], 0.035, 0.022, [s, 0, 0]);
          for (const q of [-1, 1])
            slat(
              [s * (hx - 0.012), 0.15, q * 0.07],
              [s * (hx - 0.012), 0.15, q * (hz - 0.02)],
              0.04,
              0.022,
              [s, 0, 0],
              { caps: 0, bev: 0 },
            );
          if (top)
            for (const q of [-1, 1]) {
              g.ao = 0.8;
              slat(
                [s * (hx - 0.04), 0.02, q * (hz - 0.037)],
                [s * (hx - 0.04), 0.195, q * (hz - 0.037)],
                0.035,
                0.035,
                [s, 0, 0],
                { bev: 0, caps: 1 },
              );
              g.ao = 1;
            }
        }
        g.pop();
      }
    } else if (e.kind === 'timbers') {
      const look = (k = 1) =>
        mat(g, 'wood', tint(mix3([0.13, 0.12, 0.106], [0.25, 0.235, 0.21], R() * 0.9), R.range(0.85, 1.15) * k), {
          age: 0.9,
          seed: R(),
          ao: 0.9,
        });
      for (const s of [-0.8, 0.8]) {
        look(0.7);
        g.ao = 0.6;
        beam(g, [s, 0.04, -0.5], [s, 0.04, 0.5], 0.1, 0.08, [0, 1, 0], { bev: 0, bottom: false });
      }
      const n = lod ? 2 : 4;
      for (let i = 0; i < n; i++) {
        look();
        const w = 0.8 / n,
          z = -0.4 + (i + 0.5) * w,
          l = R.range(1.1, 1.45),
          o = R.jit(0.25),
          t = R.range(0.15, 0.16),
          sk = R.jit(0.03);
        beam(g, [-l + o, 0.08 + t / 2, z - sk], [l + o, 0.08 + t / 2, z + sk], w - 0.03, t, [0, 1, 0], {
          bev: 0.015,
          bottom: false,
          endgrain: true,
        });
      }
      for (let i = 0; i < (lod ? 1 : 2); i++) {
        look(1.05);
        g.ao = 1;
        const l = R.range(0.9, 1.25),
          o = R.jit(0.3),
          z = (i - 0.5) * 0.3,
          sk = R.jit(0.08);
        beam(g, [-l + o, 0.29, z - sk], [l + o, 0.29, z + sk], lod ? 0.4 : 0.16, 0.1, [0, 1, 0], {
          bev: 0.012,
          bottom: false,
          endgrain: true,
        });
      }
      if (!lod) {
        for (let i = 0; i < 3; i++) {
          look(1.2);
          g.ao = 1;
          const l = R.range(0.9, 1.3),
            o = R.jit(0.35),
            z = (i - 1) * 0.16,
            sk = R.jit(0.15),
            y = 0.36 + i * 0.02;
          beam(g, [-l + o, y, z - sk], [l + o, y, z + sk], 0.14, 0.034, [0, 1, 0], {
            bev: 0.005,
            flat: true,
            bottom: false,
          });
        }
        look(1.1);
        g.ao = 1;
        beam(g, [-1.0, 0.02, 0.62], [1.1, 0.02, 0.7], 0.15, 0.04, [0, 1, 0], { bev: 0.005, flat: true, bottom: false });
      }
    } else if (e.kind === 'planks') {
      g.pop();
      g.at(p[0], p[1], p[2], R.jit(0.15));
      if (lod) {
        mat(g, 'deck', mix3([0.27, 0.21, 0.14], P.side, 0.4), { age: 0.45, seed: 0.2 });
        g.bx(-1.1, 0, -0.1, 1.1, 0.1, 0.18, { skip: 'y' });
        g.pop();
        continue;
      }
      for (let i = 0; i < 3; i++) {
        mat(g, 'deck', tint(mix3([0.27, 0.21, 0.14], P.side, 0.35), R.range(0.85, 1.1)), { age: 0.45, seed: R() });
        const l = R.range(0.9, 1.3);
        beam(
          g,
          [-l, 0.02 + i * 0.036, i * 0.05],
          [l, 0.02 + i * 0.036, i * 0.05 + R.jit(0.1)],
          0.145,
          0.034,
          [0, 1, 0],
          { bev: 0.004 },
        );
      }
    }
    g.pop();
  }
}

export function build(g, spec, ctx) {
  spec = spec || {};
  ctx = ctx || {};
  noteJetty(ctx.layout, spec);
  const P = plan(spec, ctx);
  if (P.deck === 'across') {
    const n = Math.max(1, Math.round((P.W - 0.1) / 0.6)),
      w = n * 0.6;
    P.joists = [];
    for (let i = 0; i <= n; i++) P.joists.push(clamp(-w / 2 + i * 0.6, -P.hw + 0.04, P.hw - 0.04));
    P.j0 = -w / 2;
  } else {
    P.joists = [];
    P.j0 = P.u0 + 0.05;
    for (let u = P.j0; u < P.u1; u += 0.6) P.joists.push(u);
    const n = Math.max(1, Math.round(P.W / 1.1));
    P.stringers = [];
    for (let i = 0; i <= n; i++) P.stringers.push(lerp(-P.hw + 0.15, P.hw - 0.15, i / n));
  }
  const area = P.span * P.W,
    k = area / (P.hero ? 45 : 30);
  const Q = {
    seg: k < 1.3 ? 0.5 : k < 2.5 ? 0.8 : k < 4 ? 1.2 : 2.0,
    bev: k < 5,
    cup: k < 1.3,
    inner: k < 3,
    seg8: k < 2 ? 7 : 5,
    bolts: k < 3,
  };
  const faceA = P.style === 'quay' ? (2 * P.span + P.W) * 0.9 : (P.nB + 1) * 2 * (P.cribL + P.W) * 0.9;
  Q.stoneSp = clamp(((faceA / 0.9) * 3.5) / (130 * Math.max(1, Math.sqrt(k))), 0.3, 1.5);
  g.push(chain(P.flip < 0 ? RY(Math.PI) : T(0, 0, 0)));
  const v0i = g.nv;
  buildDeck(g, P, Q);
  const v1i = g.nv;
  buildFrame(g, P, Q);
  buildSupports(g, P, Q);
  buildEnd(g, P, Q, P.root, 0);
  buildEnd(g, P, Q, P.head, 1);
  buildFittings(g, P, Q);
  g.anchor('deck', [0, P.Y(P.L / 2, 0), 0], [0, 1, 0]);
  g.pop();
  const solid = Math.min(P.u1, P.open);
  if (g.lod === 0 && ctx.toWorld && solid < P.L - 0.3 && (P.slip || P.open < 1e8)) {
    const W = (u, v, y) => ctx.toWorld([P.toX(u), y, P.toZ(v)]),
      pts = [];
    for (const a of g.anchors)
      if (a.kind === 'moor') {
        const u = P.flip * a.p[0] + P.L / 2,
          v = P.flip * a.p[2];
        if (u > solid - 1.5 && Math.abs(v) > P.hw)
          pts.push({ p: W(u, v, Math.min(a.p[1], P.Y(u, 0) + 0.35)), post: true });
      }
    if (P.deck === 'across')
      for (let u = solid + 0.3; u < P.u1 - 0.2; u += 0.6)
        for (const v of [P.joists[0], P.joists[P.joists.length - 1]]) pts.push({ p: W(u, v, P.Y(u, v) - P.th - 0.06) });
    noteTies(ctx.layout, spec.id, { a: W(0, 0, 0), b: W(solid, 0, 0), pts });
  }
  for (let i = v0i; i < g.nv; i++) {
    const m = g.v[i * VF + 11];
    if (m === MAT.enamel) {
      wxSet(g, i, WX.fit, 0);
      g.v[i * VF + 14] = 0.3;
    } else if (m !== MAT.rope && m !== MAT.dark)
      wxSet(
        g,
        i,
        Math.abs(g.v[i * VF + 21] - WX.strip) < 0.005 ? WX.strip : WX.jetty,
        i < v1i ? P.lichen : P.lichen * 0.5,
      );
  }
  if (g.obj && g.obj.ctx && !g.obj.ctx.marine) {
    const X = (u) => P.toX(u),
      Z = (v) => P.toZ(v),
      marks = [];
    const iron = P.fit !== 'post' && !P.zinc && !(P.fit === 'cleat' && P.age > 0.8);
    for (const c of P.cleats) marks.push([X(c.u), Z(c.s * (P.hw - 0.12)), 0.3, iron ? 1 : 0.3, 0.25]);
    for (const b of P.bollards) marks.push([X(b.u), Z(b.v), 0.55, b.kind === 'iron' ? 1 : 0.4, 0.8]);
    for (const q of P.extras)
      marks.push([X(q.u), Z(q.v), (FOOT[q.kind] || 0.5) * 1.5, 0, q.kind === 'coil' || q.kind === 'buoy' ? 0.4 : 0.9]);
    if (P.ladder)
      marks.push([
        X(P.ladder.end ? P.u1 - 0.3 : P.ladder.u),
        Z(P.ladder.end ? P.ladder.v : P.ladder.s * (P.hw - 0.3)),
        0.5,
        P.ladder.kind === 'metal' ? 0.6 : 0.2,
        0.2,
      ]);
    if (P.buoyPost) marks.push([X(P.buoyPost.u), Z(P.buoyPost.s * (P.hw - 0.1)), 0.4, 0.3, 0.5]);
    if (P.hatch) marks.push([X(P.hatch.u), Z(P.hatch.v), P.hatch.a * 1.5, 0.3, 0.6]);
    const low = [];
    for (let i = 0; i <= 16; i++) {
      const u = lerp(P.u0, P.u1, i / 16);
      low.push(clamp(-P.defl(u, 0) / 0.08));
    }
    g.obj.ctx.marine = {
      kind: 'jetty',
      harbour: P.harbour,
      x0: X(P.u0),
      x1: X(P.u1),
      hw: P.hw,
      flip: P.flip,
      walk: Z(P.walk),
      walkW: P.walkW,
      age: P.age,
      lichen: P.lichen,
      root: P.root.joined ? 0 : 1,
      head: P.head.joined ? 0 : 1,
      marks,
      low,
      y: P.H,
      across: P.deck === 'across',
      seed: P.seed,
      moor: Z(P.moorSide),
      taper: P.taper,
    };
  }
  return {
    lodDist: [P.harbour && P.hero ? 50 : P.hero ? 40 : 32, 170],
    bounce: [0.2, 0.19, 0.17],
    deckY: P.H,
    style: P.style,
    deck: P.deck,
  };
}
