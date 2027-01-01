import { SKULL, makeFrame } from './frame.js';
import { curve, ss, cl, mix, gs, norm, cross, dot, sub, add, mul, mad, len, g3, rot } from './v3.js';
import { renorm, interp } from './carry.js';
import { SUBJECT } from './subject.js';

export const DEF = {
  muzzle: 1.0,
  muzzleW: 1.0,
  muzzleD: 1.0,
  stop: 1.0,
  brow: 1.0,
  cheekbone: 1.0,
  masseter: 1.0,
  temporalis: 1.0,
  pad: 1.0,
  chin: 1.0,
  jowl: 1.0,
  bridge: 0.6,
  flat: 0,
  jawLine: 0,
  taper: 0,
  lower: 0,
  crownH: 0,
  crownFlat: 0,
  wedge: 0,
  planes: 1.0,
  furMuzzle: 1.5,
  furFace: 6,
  furBrow: 3,
  furCrown: 5,
  furTemple: 11,
  furCheek: 12,
  furRuff: 24,
  furChin: 3,
  furJaw: 6,
  furThroat: 14,
  furNape: 14,
  ruffV: -4,
  ruffU: 18,
  ruffFwd: 44,
  ruffUp: 0.1,
  ruffLow: 2.2,
  ruffTaper: 0.12,
  fit: 1,
  fitTop: 0.5,
  fitJaw: 0.6,
  neck: 1,
  stand: 0.3,
  standMax: 10,
  lie: 0,
  eyeU: 79.5,
  eyeV: 27,
  eyeW: 22.5,
  eyeR: 10.8,
  eyeTurn: 44,
  eyeGaze: 28,
  eyeLift: 4,
  eyeTilt: 6,
  eyeLen: 21,
  sockIn: 1.5,
  sockOut: 3.0,
  earU: 14,
  earV: 46,
  earW: 40,
  earH: 85,
  earLean: 24,
  earBack: 0,
  earOpen: 32,
  earWidth: 56,
  noseW: 25,
  noseH: 18,
  k: 1,
};

function tab(K, u0 = -120, u1 = 200) {
  const f = curve(K),
    T = new Float32Array(u1 - u0 + 2);
  for (let i = 0; i < T.length; i++) T[i] = f(u0 + i);
  return (u) => {
    const x = cl(u - u0, 0, u1 - u0),
      i = x | 0;
    return T[i] + (T[i + 1] - T[i]) * (x - i);
  };
}
const over = (f) =>
  tab(
    Array.from({ length: 136 }, (_, i) => {
      const u = -80 + i * 2;
      return [u, f(u)];
    }),
  );

export const BONE = {
  top: [
    [2, 42],
    [7, 47],
    [14, 51],
    [24, 53],
    [32, 53.5],
    [44, 53],
    [56, 51.5],
    [67, 49.5],
    [79, 46.5],
    [86, 44],
    [93, 40.5],
    [102, 35.5],
    [111, 31],
    [121, 28.3],
    [131, 26],
    [138, 24.5],
    [144, 22.5],
    [148, 17],
    [153, 9],
    [155, 3],
  ],
  bot: [
    [5, 7],
    [19, -1],
    [35, -10],
    [46, -13],
    [56, -15],
    [71, -21],
    [82, -22],
    [95, -21],
    [108, -19],
    [121, -16],
    [133, -12.5],
    [139, -10.5],
    [147, -6],
    [153, -1],
  ],
  w: [
    [0, 10],
    [8, 20],
    [20, 24],
    [35, 24.5],
    [48, 21],
    [58, 16],
    [68, 20],
    [78, 17],
    [88, 20],
    [100, 16.5],
    [115, 13],
    [130, 11.5],
    [141, 12],
    [150, 8.5],
    [155, 4],
  ],
  arch: [
    [24, 26],
    [32, 32],
    [42, 37.5],
    [52, 40],
    [64, 37.5],
    [76, 31],
    [88, 22],
    [96, 18],
  ],
  jaw: [
    [30, 22],
    [50, 22],
    [70, 21],
    [90, 18],
    [110, 14],
    [130, 10.5],
    [146, 7],
  ],
};

function sectR(vc, th, S) {
  const dx = Math.sin(th),
    dy = Math.cos(th);
  const inside = (r) => {
    const x = dx * r,
      y = vc + dy * r,
      up = y > S.mid,
      H = up ? S.top - S.mid : S.mid - S.bot;
    const q = Math.abs(y - S.mid) / H;
    if (q >= 1) return false;
    const w = S.W * (1 - (up ? S.tap : S.ltap) * Math.pow(q, 1.3)),
      e = up ? S.e : S.le;
    return Math.pow(x / w, e) + Math.pow(q, e) < 1;
  };
  let lo = 0,
    hi = 220;
  for (let i = 0; i < 18; i++) {
    const m = (lo + hi) / 2;
    if (inside(m)) lo = m;
    else hi = m;
  }
  return lo;
}

export function anatomy(o) {
  const Q = { ...DEF, ...o };
  const mu = (u) => (u <= 90 ? u : 90 + (u - 90) / Q.muzzle);
  const um = (u) => (u <= 90 ? u : 90 + (u - 90) * Q.muzzle);
  const bTop = tab(BONE.top),
    bBot = tab(BONE.bot),
    bW = tab(BONE.w),
    arch = tab(BONE.arch),
    jW = tab(BONE.jaw);
  const mz = (u) => ss(88, 112, u),
    D = Q.muzzleD - 1,
    ch = Q.chin - 1;
  const tTop = tab([
    [0, 3],
    [40, 2.5],
    [80, 2],
    [105, 2],
    [140, 2],
  ]);
  const tBot = tab([
    [30, 10],
    [60, 7],
    [90, 6],
    [110, 7],
    [130, 8],
    [145, 8],
  ]);
  const tSide = tab([
    [20, 5],
    [50, 3],
    [75, 3],
    [90, 5],
    [100, 6.5],
    [112, 7],
    [125, 7],
    [140, 5.5],
  ]);
  const cart = tab([
    [136, 26.5],
    [144, 24],
    [150, 22],
    [155, 20.3],
    [159, 18.3],
    [162, 16],
    [164, 13.5],
    [165, 11.5],
  ]);
  const nape = tab([
    [-80, -4],
    [-60, 14],
    [-45, 29],
    [-30, 41],
    [-15, 49.5],
    [0, 53.5],
    [15, 55],
  ]);
  const throat = tab([
    [-80, -200],
    [-50, -170],
    [-30, -140],
    [-15, -105],
    [0, -80],
    [15, -62],
    [30, -50],
    [45, -42],
    [60, -36],
    [80, -32],
    [100, -29],
  ]);
  const front = tab([
    [136, -20],
    [143, -18],
    [148, -16],
    [152, -13],
    [156, -9],
    [159.5, -4],
    [162.5, 1.5],
    [164.5, 7],
    [165, 10.5],
  ]);
  const frontW = tab([
    [138, 17],
    [146, 15],
    [152, 13.5],
    [157, 11.5],
    [161, 9.5],
    [164, 6],
    [165, 3.5],
  ]);
  const tp = (u) => Q.taper * ss(112, 150, u);
  const topL = tab([
    [-60, 28],
    [-40, 44],
    [-20, 57],
    [0, 64.5],
    [20, 68],
    [40, 69.5],
    [55, 69.5],
    [68, 68],
    [78, 64.5],
    [87, 58.5],
    [96, 50],
    [104, 42],
    [112, 36.5],
    [122, 32],
    [134, 28],
    [146, 24],
    [154, 21],
    [162, 17.5],
  ]);
  const jawL = tab([
    [-10, -116],
    [10, -96],
    [25, -80],
    [38, -64],
    [48, -52],
    [56, -44.5],
    [64, -40.5],
    [76, -38],
    [90, -35.5],
    [105, -32.5],
    [120, -29],
    [134, -25.5],
    [143, -23],
    [149, -20],
    [154, -15.5],
    [158, -10],
    [162, -2],
  ]);
  const topW = tab([
    [-60, 30],
    [-40, 46],
    [-20, 59],
    [0, 65.5],
    [20, 67.5],
    [40, 67.5],
    [55, 66],
    [68, 62.5],
    [78, 58.5],
    [87, 54],
    [96, 49],
    [104, 44.5],
    [112, 40],
    [122, 35],
    [134, 30],
    [146, 25.2],
    [154, 21.8],
    [162, 17.8],
  ]);
  const wedgeW = tab([
    [70, 0],
    [85, 2.5],
    [100, 6],
    [110, 5.5],
    [120, 4],
    [130, 2.5],
    [140, 0.8],
    [150, -0.6],
    [160, -1],
  ]);
  const topA = (u) => mix(topL(u), topW(u), Q.wedge);
  const lowL = tab([
    [-80, 0.5],
    [-40, 0.8],
    [-10, 1],
    [20, 1],
    [40, 0.92],
    [60, 0.75],
    [75, 0.55],
    [90, 0.25],
    [104, 0],
  ]);
  const jawK = (u) => Q.jawLine * ss(-10, 20, u) * (1 - ss(158, 164, u));
  const fTop = over((u) => {
    let t = bTop(u) + tTop(u);
    t = mix(nape(u), t, ss(0, 22, u));
    t = mix(t, cart(u), ss(134, 143, u));
    const line = mix(50, 22, (u - 72) / 78);
    t += Q.bridge * Math.max(0, line - t) * ss(72, 86, u) * (1 - ss(140, 152, u));
    return (
      t -
      2.5 * (Q.stop - 1) * gs(u, 106, 10) +
      1.5 * (Q.brow - 1) * gs(u, 84, 12) +
      D * 10 * mz(u) * (1 - ss(155, 165, u)) -
      2.2 * tp(u) * (1 - ss(158, 165, u))
    );
  });
  const fBot = over((u) => {
    let b = bBot(u) - tBot(u) - 6 * (Q.jowl - 1) * gs(u, 55, 25);
    b = mix(throat(u) - 6 * (Q.jowl - 1) * gs(u, 40, 30), b, ss(55, 95, u));
    b = mix(b, front(u), ss(132, 142, u));
    b = b - 4 * ch * gs(u, 142, 12) - D * 30 * mz(u) * (1 - ss(154, 165, u)) + 2.5 * tp(u) * (1 - ss(150, 162, u));
    return Q.jawLine > 0 ? mix(b, jawL(u) + 2 * tp(u) + mix(12, 2.5, ss(40, 110, u)), jawK(u)) : b;
  });
  const fW = over((u) => {
    const bw = Math.max(bW(u), u > 20 && u < 100 ? arch(u) * mix(1, Q.cheekbone, gs(u, 55, 25)) : 0);
    let w = bw + tSide(u) + 3 * (Q.masseter - 1) * gs(u, 52, 20);
    w = mix(tab0(u), w, ss(22, 40, u));
    w = mix(w, frontW(u), ss(136, 146, u));
    return w * mix(1, Q.muzzleW, ss(85, 112, u)) * (1 - 0.12 * tp(u)) + Q.wedge * wedgeW(u);
  });
  function tab0(u) {
    return mix(44, 38, ss(-50, 0, u)) + 4 * ss(5, 40, u);
  }
  const fMid = tab([
    [-80, -40],
    [-40, -15],
    [-10, -2],
    [20, 6],
    [50, 10],
    [75, 11],
    [95, 4],
    [115, 0],
    [135, 0],
    [150, 3],
    [160, 7],
    [166, 11],
  ]);
  const lipV = tab([
    [80, -14],
    [98, -14],
    [112, -14.3],
    [125, -13.5],
    [140, -11],
    [150, -8.5],
    [156, -5.5],
    [160, -2.5],
    [163, 1.5],
  ]);
  const E = [Q.eyeU, Q.eyeV, Q.eyeW];
  const yaw = Q.eyeTurn / 57.3,
    lift = (Q.eyeLift + 17) / 57.3;
  const ax = [Math.cos(yaw) * Math.cos(lift), Math.sin(lift), Math.sin(yaw) * Math.cos(lift)];
  const pl = Q.planes;
  const section = (u) => {
    const top = fTop(u),
      bot = fBot(u),
      mid = cl(fMid(u), bot + 0.5, top - 0.5);
    return {
      top,
      bot,
      mid,
      W: fW(u),
      e: mix(2.2, 2.3 + 0.8 * pl, ss(80, 108, u)) - 0.7 * ss(150, 163, u),
      le: mix(2.1, 2.2 + 0.5 * pl, ss(80, 110, u)),
      tap: mix(0.15, 0.38 - 0.1 * Q.wedge, ss(70, 105, u)) - 0.2 * ss(150, 163, u),
      ltap: mix(0.2, 0.32, ss(70, 110, u)),
    };
  };
  const masses = (u, v, w, a) => {
    let d = 0;
    d += 4 * Q.temporalis * gs(u, 44, 24) * gs(a, 45, 24);
    d += 5 * Q.masseter * gs(u, 52, 20) * gs(a, 112, 24);
    d += 2.5 * Q.cheekbone * gs(u, 76, 12) * gs(a, 90, 12);
    d += 2 * Q.brow * gs(u, 84, 10) * gs(a, 36, 14);
    d += 2.2 * Q.pad * gs(u, 132, 12) * gs(a, 100, 22);
    d += 1.2 * gs(u, 125, 25) * gs(a, 122, 10);
    d -= 1.4 * gs(u, 122, 28) * gs(a, 137, 8);
    d += 4 * Q.jowl * gs(u, 40, 25) * gs(a, 145, 25);
    const oc = [E[0] + ax[0] * 8, E[1] + ax[1] * 8, E[2] + ax[2] * 8];
    d -= 5 * Math.exp(-(((u - oc[0]) / 13) ** 2 + ((v - oc[1]) / 10) ** 2 + ((w - oc[2]) / 14) ** 2));
    return d;
  };
  const region = (u0, v, w) => {
    const u = mu(u0),
      aw = Math.abs(w),
      muz = ss(94, 110, u),
      lv = lipV(u),
      below = ss(lv + 2, lv - 4, v);
    const de = Math.hypot(u - E[0] - 5, v - E[1], aw - E[2] - 5);
    return {
      muzzle: muz * (1 - below),
      bridge: ss(88, 102, u) * ss(14, 5, aw) * ss(8, 18, v),
      pad: gs(u, 127, 14) * gs(v, 0, 9) * ss(6, 12, aw),
      brow: gs(u, 82, 14) * gs(v, 41, 9) * ss(4, 12, aw),
      crown: ss(88, 68, u) * ss(-15, 5, u) * ss(36, 48, v),
      cheek: gs(u, 62, 20) * gs(v, 6, 18) * ss(18, 28, aw),
      ruff: gs(u, Q.ruffU + 6, 28) * gs(v, 5, 32) * ss(18, 32, aw),
      chin: ss(108, 122, u) * below,
      jaw: ss(40, 60, u) * (1 - ss(108, 122, u)) * below,
      throat: ss(80, 50, u) * ss(-22, -40, v),
      nape: ss(10, -15, u) * ss(10, 30, v),
      socket: ss(24, 12, de),
    };
  };
  const ru = Q.ruffU,
    rf = Q.ruffFwd,
    side = Q.furCheek + Q.furRuff;
  const bT = tab([
    [-80, Q.furNape],
    [-25, Q.furNape],
    [0, mix(Q.furNape, Q.furCrown, 0.5)],
    [30, Q.furCrown],
    [60, mix(Q.furCrown, Q.furBrow, 0.6)],
    [82, Q.furBrow],
    [98, mix(Q.furBrow, Q.furMuzzle, 0.6)],
    [115, Q.furMuzzle],
    [170, Q.furMuzzle],
  ]);
  const bS = tab([
    [-80, Q.furNape * 1.3],
    [-45, mix(Q.furNape, side, 0.6)],
    [-15, side * 0.92],
    [ru, side],
    [ru + rf * 0.5, side * 0.85],
    [ru + rf, side * 0.5],
    [ru + rf * 1.4, mix(Q.furFace, side, 0.14)],
    [96, Q.furFace],
    [112, mix(Q.furFace, Q.furMuzzle, 0.55)],
    [128, Q.furMuzzle],
    [170, Q.furMuzzle],
  ]);
  const bU = tab([
    [-80, Q.furThroat],
    [30, Q.furThroat],
    [60, mix(Q.furThroat, Q.furJaw, 0.55)],
    [85, Q.furJaw],
    [110, mix(Q.furJaw, Q.furChin, 0.6)],
    [130, Q.furChin],
    [170, Q.furChin * 0.6],
  ]);
  const col = (k) => tab(SUBJECT.envelope.map((r) => [r[0], r[k]]));
  const sT = col(1),
    sB = col(2),
    sW = col(3),
    sM = col(4);
  const fitK = (u) => Q.fit * ss(-60, -20, u);
  const coatSection = (u) => {
    const S = section(u),
      k = ss(98, 55, u),
      f = fitK(u),
      uu = Math.min(u, 160);
    let t = bT(u),
      s = bS(u),
      b = bU(u),
      mid = mix(S.mid, Q.ruffV + 8 * ss(40, 90, u), k);
    let e = mix(S.e, 1.8 + Q.furTemple / 15, k),
      le = mix(S.le, Q.ruffLow, k),
      tap = mix(S.tap, Q.ruffUp, k),
      ltap = mix(S.ltap, Q.ruffTaper, k);
    if (f > 0) {
      const sh = SUBJECT.shape,
        m = ss(75, 110, u);
      const uq = Math.max(uu, 0),
        Sq = u < 0 ? section(0) : S;
      const dt = Math.max(1, sT(uq) - Sq.top),
        ds = Math.max(1, sW(uq) - Sq.W),
        db = Math.max(1, S.bot - sB(uu));
      t = mix(t, dt * mix(1, Q.furCrown / DEF.furCrown, ss(110, 70, u)), f * Q.fitTop);
      s = mix(s, ds * mix(1, side / (DEF.furCheek + DEF.furRuff), ss(105, 70, u)), f);
      b = mix(b, db * mix(1, Q.furThroat / DEF.furThroat, ss(80, 40, u)), f * Q.fitJaw * ss(20, 60, u));
      mid = mix(mid, sM(uq) + (Q.ruffV - DEF.ruffV) * k + Math.min(0, u) * 0.5, f);
      e = mix(e, mix(sh.e + (Q.furTemple - DEF.furTemple) / 20, 2.8, m), f);
      le = mix(le, mix(sh.le + Q.ruffLow - DEF.ruffLow, 2.6, m), f);
      tap = mix(tap, mix(sh.tap + Q.ruffUp - DEF.ruffUp, 0.4, m), f);
      ltap = mix(ltap, mix(sh.ltap + Q.ruffTaper - DEF.ruffTaper, 0.3, m), f);
    }
    if (Q.flat > 0)
      t = mix(
        t,
        Math.max(1, topA(u) + Q.crownH * ss(110, 70, u) - 1.0 * tp(u) - S.top),
        Q.flat * ss(-70, -30, u) * (1 - ss(155, 164, u)),
      );
    if (Q.jawLine > 0) b = mix(b, Math.max(1, S.bot - (jawL(u) + 2 * tp(u))), jawK(u));
    if (Q.lower) t = Math.max(1, t - Q.lower * lowL(u));
    e += Q.crownFlat * k;
    const top = S.top + t,
      bot = S.bot - b;
    return { top, bot, mid: cl(mid, bot + 0.5, top - 0.5), W: S.W + s, e, le, tap, ltap };
  };
  return { Q, section, coatSection, masses, region, mu, um, lipV, fTop, fBot, fW, bTop, bBot, bW, arch, E, ax };
}

const U0 = -80,
  NS = 170,
  NT = 61,
  S1 = 140;
function makeCore(u1) {
  const vc = tab([
    [-80, -45],
    [-50, -25],
    [-25, -8],
    [0, 4],
    [30, 10],
    [60, 11],
    [85, 9],
    [110, 5],
    [140, 4],
    [190, 4],
  ]);
  const org = (i) => (i <= S1 ? [U0 + ((u1 - U0) * i) / S1, 0] : [u1, (((i - S1) / (NS - 1 - S1)) * Math.PI) / 2]);
  const dir = (i, th) => {
    const ph = org(i)[1],
      c = Math.cos(ph);
    return [Math.sin(ph), c * Math.cos(th), c * Math.sin(th)];
  };
  const param = (u, v, w) => {
    if (u <= u1) {
      const dv = v - vc(u);
      return [((u - U0) / (u1 - U0)) * S1, Math.atan2(Math.abs(w), dv), Math.hypot(w, dv)];
    }
    const dv = v - vc(u1),
      rr = Math.hypot(w, dv),
      du = u - u1;
    return [S1 + (Math.atan2(du, rr) / (Math.PI / 2)) * (NS - 1 - S1), Math.atan2(Math.abs(w), dv), Math.hypot(du, rr)];
  };
  const point = (i, th, r, sg = 1) => {
    const [u, ph] = org(i),
      c = Math.cos(ph);
    return [u + Math.sin(ph) * r, vc(u) + c * Math.cos(th) * r, sg * c * Math.sin(th) * r];
  };
  return { vc, org, dir, param, point, u1 };
}
const samp = (T, i, th) => {
  i = cl(i, 0, NS - 1.001);
  const j = cl((th / Math.PI) * (NT - 1), 0, NT - 1.001),
    a = i | 0,
    b = j | 0,
    x = i - a,
    y = j - b,
    o = a * NT + b;
  return (T[o] * (1 - y) + T[o + 1] * y) * (1 - x) + (T[o + NT] * (1 - y) + T[o + NT + 1] * y) * x;
};
function blurT(T, it, k = 0.5) {
  let A = T.slice(),
    B = T.slice();
  for (let n = 0; n < it; n++) {
    for (let i = 0; i < NS; i++)
      for (let j = 0; j < NT; j++) {
        const o = i * NT + j;
        let s = 0,
          c = 0;
        if (i > 0) {
          s += A[o - NT];
          c++;
        }
        if (i < NS - 1) {
          s += A[o + NT];
          c++;
        }
        if (j > 0) {
          s += A[o - 1];
          c++;
        }
        if (j < NT - 1) {
          s += A[o + 1];
          c++;
        }
        B[o] = A[o] + (s / c - A[o]) * k;
      }
    [A, B] = [B, A];
  }
  return A;
}
function insideS(S, x, y) {
  const up = y > S.mid,
    H = up ? S.top - S.mid : S.mid - S.bot,
    q = Math.abs(y - S.mid) / H;
  if (q >= 1) return false;
  const w = S.W * (1 - (up ? S.tap : S.ltap) * Math.pow(q, 1.3)),
    e = up ? S.e : S.le;
  return Math.pow(Math.abs(x) / w, e) + Math.pow(q, e) < 1;
}

export function build(ctx) {
  const { m, n, base } = ctx;
  const N = anatomy(ctx.P.form),
    Q = N.Q;
  const F = makeFrame(ctx.P.frame);
  const core = makeCore(N.um(140));
  const nb = ctx.range(0)[0].i1;
  const mk = (f) => {
    const cache = new Map();
    return (u) => {
      const k = Math.round(u * 4);
      let s = cache.get(k);
      if (!s) cache.set(k, (s = f(k / 4)));
      return s;
    };
  };
  const sec = mk(N.section),
    csec = mk(N.coatSection);
  const cast = (S, i, th, lim) => {
    const [u, ph] = core.org(i),
      vc = core.vc(u);
    if (i <= S1) return sectR(vc, th, S(N.mu(u)));
    const d = core.dir(i, th),
      ins = (r) => {
        const uu = N.mu(u + d[0] * r);
        return uu < lim && insideS(S(uu), d[2] * r, vc + d[1] * r);
      };
    let lo = 0,
      hi = 60;
    for (let s = 0; s < 16; s++) {
      const md = (lo + hi) / 2;
      if (ins(md)) lo = md;
      else hi = md;
    }
    return lo;
  };
  let RF = new Float32Array(NS * NT),
    RC = new Float32Array(NS * NT);
  for (let i = 0; i < NS; i++)
    for (let j = 0; j < NT; j++) {
      const th = (j / (NT - 1)) * Math.PI,
        r = cast(sec, i, th, 165),
        p = core.point(i, th, r);
      const ms = N.masses(N.mu(p[0]), p[1], p[2], th * 57.3) * (i > S1 ? 1 - ss(S1, S1 + 15, i) : 1);
      const rc = cast(csec, i, th, 165),
        thick = ss(4, 20, rc - r);
      RF[i * NT + j] = r + ms;
      RC[i * NT + j] = Math.max(r + ms + 0.8, rc + ms * (1 - 0.7 * thick));
    }
  RF = blurT(RF, 4, 0.5);
  RC = blurT(RC, 6, 0.5);
  const DP = RC.map((r, i) => Math.max(0.8, r - RF[i]));
  const lieK = blurT(
    RC.map((r, i) => {
      const a = ((i % NT) / (NT - 1)) * 180,
        u = N.mu(core.org(i)[0]);
      return mix(1, mix(mix(0.45, 1.7, ss(30, 75, a)), 0.55, ss(125, 160, a)), Q.lie * ss(105, 80, u));
    }),
    3,
    0.5,
  );
  const RS = blurT(
    RC.map((r, i) =>
      Math.max(
        RF[i],
        r - Math.min(Q.standMax * Math.max(1, lieK[i]), 1 + Math.max(0, DP[i] - 1.5) * Q.stand * lieK[i]),
      ),
    ),
    3,
    0.5,
  );
  const P0 = base.pos,
    sk = new Float32Array(3 * n),
    prm = new Float32Array(3 * n).fill(-1);
  for (let v = 0; v < n; v++) {
    const q = F.toSkull(g3(P0, v));
    sk.set(q, 3 * v);
    if (v < nb && P0[3 * v] > 0.15 && P0[3 * v + 1] > 0.25) prm.set(core.param(q[0], q[1], q[2]), 3 * v);
  }
  const W = ctx.w,
    W0 = new Float32Array(n);
  for (let v = 0; v < nb; v++)
    if (prm[3 * v] > -1e9 && prm[3 * v + 1] >= 0)
      W0[v] = ss(-60, 0, sk[3 * v]) * ss(0.265, 0.31, P0[3 * v + 1]) * ss(0.05, 0.6, ctx.headW[v]) * Q.k;
  const Ws = ctx.smooth(W0, 1, 8, 0.5);
  for (let v = 0; v < nb; v++) W[v] = prm[3 * v + 1] < 0 ? 0 : Ws[v] < 0.002 ? 0 : Ws[v];
  const R = (p) => F.toRest(p),
    Dr = (d) => norm(F.dirRest(d));
  const L = {};
  for (const k in SKULL)
    if (Array.isArray(SKULL[k])) {
      const p = SKULL[k];
      L[k] = R([N.um(p[0]), p[1], p[2]]);
    }
  const yawDir = (yaw, pitch = 0) => {
    const a = yaw / 57.3,
      b = pitch / 57.3;
    return [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)];
  };
  const axR = yawDir(Q.eyeTurn, Q.eyeLift),
    gzR = yawDir(Q.eyeGaze, Q.eyeLift - 2);
  let tgR = norm(cross([0, 1, 0], axR));
  if (tgR[0] > 0) tgR = mul(tgR, -1);
  let upR = norm(cross(axR, tgR));
  if (upR[1] < 0) upR = mul(upR, -1);
  const tl = Q.eyeTilt / 57.3;
  tgR = norm(add(mul(tgR, Math.cos(tl)), mul(upR, Math.sin(tl))));
  upR = norm(cross(axR, tgR));
  if (upR[1] < 0) upR = mul(upR, -1);
  const E = N.E,
    er = Q.eyeR * F.mm,
    hl = (Q.eyeLen / 2) * F.mm,
    cR = R(E),
    front = mad(cR, axR, Math.sqrt(Math.max(er * er * 0.1, er * er - hl * hl * 0.8)));
  const eye = {
    c: cR,
    r: er,
    axis: axR,
    gaze: gzR,
    tangent: tgR,
    up: upR,
    inner: mad(front, tgR, -hl),
    outer: mad(front, tgR, hl),
    len: 2 * hl,
    open: mad(cR, axR, er),
  };
  const XF = base.eyes.map((e) => eyeXf(e, eye));
  const X = new Float32Array(3 * n);
  X.set(P0);
  const sock = new Float32Array(n);
  for (let v = 0; v < nb; v++) {
    if (W[v] <= 0) continue;
    const sg = sk[3 * v + 2] < 0 ? -1 : 1,
      i = prm[3 * v],
      th = prm[3 * v + 1];
    let t = F.toRest(core.point(i, th, mix(prm[3 * v + 2], samp(RS, i, th), W[v]), sg));
    const xf = XF.find((x) => x.s === sg),
      q = sub(g3(P0, v), xf.c0),
      d = len(q) / xf.r0;
    if (d < Q.sockOut) {
      const k = ss(Q.sockOut, Q.sockIn, d);
      sock[v] = k;
      const r = xf.map(g3(P0, v));
      t = [mix(t[0], r[0], k), mix(t[1], r[1], k), mix(t[2], r[2], k)];
    }
    X.set(t, 3 * v);
  }
  const Dl = new Float32Array(3 * n);
  for (let i = 0; i < 3 * nb; i++) Dl[i] = X[i] - P0[i];
  const bw = new Float32Array(n);
  for (let v = 0; v < nb; v++) bw[v] = W[v] > 0 ? (0.4 + 0.6 * (1 - ss(0.85, 1, W[v]))) * (1 - sock[v]) : 0;
  const Ds = ctx.smooth(Dl, 3, 10, 0.5, bw);
  const depth = new Float32Array(n),
    coatD = new Float32Array(n);
  for (let v = 0; v < nb; v++) {
    if (W[v] <= 0) continue;
    for (let k = 0; k < 3; k++) m.pos[3 * v + k] = P0[3 * v + k] + Ds[3 * v + k];
    const p = core.param(...F.toSkull(g3(m.pos, v)));
    depth[v] = mix(Math.max(0.8, samp(RC, p[0], p[1]) - p[2]), 1.2, sock[v]) * F.mm;
    coatD[v] = samp(DP, p[0], p[1]) * mix(1, samp(lieK, p[0], p[1]), 0.8) * F.mm;
  }
  if (Q.neck > 0) {
    const Nk = new Float32Array(3 * n);
    for (let v = 0; v < nb; v++) {
      const u = sk[3 * v],
        y = sk[3 * v + 1],
        z = sk[3 * v + 2];
      if (u < -110 || u > 60 || y < -140 || y > 80 || ctx.headW[v] + ctx.neckW[v] < 0.3) continue;
      const k =
        gs(u, -22, 32) *
        gs(y, -38, 42) *
        ss(10, 40, Math.abs(z)) *
        (1 - 0.6 * W[v]) *
        ss(0.3, 0.7, ctx.headW[v] + ctx.neckW[v]);
      const kn = gs(u, -35, 28) * gs(y, 30, 25) * (1 - ss(20, 45, Math.abs(z))) * (1 - 0.5 * W[v]);
      const d = F.dirRest([-0.6 * kn * 7, 0.8 * kn * 7, (z < 0 ? -1 : 1) * k * 9]);
      for (let c = 0; c < 3; c++) Nk[3 * v + c] = d[c] * F.mm * Q.neck * Q.k;
    }
    const Ns = ctx.smooth(Nk, 3, 8, 0.5);
    for (let i = 0; i < 3 * nb; i++) m.pos[i] += Ns[i];
    ctx.neckFill = Ns;
  }
  const sdfOf = (T) => (u, v, w) => {
    const p = core.param(u, v, w);
    return p[2] - samp(T, p[0], p[1]);
  };
  const skin = sdfOf(RS),
    coat = sdfOf(RC);
  const side = (f, u, v) => {
    let w = 120;
    for (let s = 0; s < 200; s++) {
      const q = f(u, v, w);
      if (q < 0.05) return w;
      w -= Math.max(0.25, q * 0.7);
      if (w < 0) return 0;
    }
    return w;
  };
  const surf = (u, v) => side(skin, u, v),
    coatW = (u, v) => side(coat, u, v);
  const lip = [];
  for (let k = 0; k <= 14; k++) {
    const t = k / 14,
      uc = mix(161, 94, t),
      u = N.um(uc),
      v = N.lipV(uc);
    lip.push(R([u, v, k === 0 ? 0 : surf(u, v)]));
  }
  const lean = Q.earLean / 57.3,
    back = Q.earBack / 57.3,
    eb = [Q.earU, Q.earV, Q.earW];
  const eAx = norm([-Math.sin(back), Math.cos(lean) * Math.cos(back), Math.sin(lean)]);
  const ear = {
    base: R(eb),
    tip: R(mad(eb, eAx, Q.earH)),
    open: Dr(yawDir(Q.earOpen, 5)),
    width: Q.earWidth * F.mm,
    axis: Dr(eAx),
    height: Q.earH * F.mm,
    notch: R([eb[0] + 6, eb[1] - 10, eb[2] + 18]),
    back: R([eb[0] - 24, eb[1] + 14, eb[2] + 4]),
  };
  const nose = {
    c: R([N.um(159), 12, 0]),
    tip: R([N.um(167), 13, 0]),
    fwd: Dr([1, -0.15, 0]),
    up: Dr([0.15, 1, 0]),
    width: Q.noseW * F.mm,
    height: Q.noseH * F.mm,
  };
  const A = (ctx.A = {
    F,
    L,
    Q,
    eye,
    ear,
    nose,
    lip,
    subject: SUBJECT,
    mouth: R([N.um(147), -9, 0]),
    skin,
    coat,
    flesh: sdfOf(RF),
    depth,
    coatDepth: coatD,
    region: N.region,
    surf,
    coatW,
    um: N.um,
    mu: N.mu,
    lipV: (u) => N.lipV(N.mu(u)),
    sk,
    socket: sock,
    coatAt: (u, v, w) => {
      const p = core.param(u, v, w),
        d = core.dir(cl(p[0], 0, NS - 1), p[1]);
      return {
        dir: [d[0], d[1], d[2] * (w < 0 ? -1 : 1)],
        r: p[2],
        th: p[1],
        flesh: samp(RF, p[0], p[1]),
        skin: samp(RS, p[0], p[1]),
        coat: samp(RC, p[0], p[1]),
        depth: samp(DP, p[0], p[1]),
      };
    },
    tables: { RF, RS, RC, DP, NS, NT, core },
    sheet: (x, y) => {
      const c = F.toSkull(eye.inner.map((q, i) => (q + eye.outer[i]) / 2)),
        t = [N.um(167), 13],
        a = [c[0] - t[0], c[1] - t[1]];
      return [c[0] + a[0] * x - a[1] * y, c[1] + a[1] * x + a[0] * y];
    },
  });
  carryStock(ctx, A, XF);
  const Nf = ctx.neckFill;
  renorm(ctx, (v) =>
    v < nb ? W[v] > 0 || (Nf && Math.abs(Nf[3 * v]) + Math.abs(Nf[3 * v + 1]) + Math.abs(Nf[3 * v + 2]) > 1e-5) : true,
  );
  ctx.fx.info.form = { eye: eye.c.map((v) => +v.toFixed(4)), nose: nose.tip.map((v) => +v.toFixed(4)) };
  ctx.fx.form = { L };
}

const rotTo = (a, b) => {
  const k = cross(a, b),
    s = len(k);
  if (s < 1e-6) return (v) => v;
  const kk = mul(k, 1 / s),
    an = Math.atan2(s, dot(a, b));
  return (v) => rot(v, kk, an);
};

function eyeXf(e, eye) {
  const mir = (p, s) => [p[0], p[1], p[2] * s];
  const s = e.center[2] > 0 ? 1 : -1,
    c1 = mir(eye.c, s),
    a1 = mir(eye.axis, s),
    t1 = mir(eye.tangent, s);
  const r1 = rotTo(e.open.axis, a1),
    t0 = r1(e.tangent);
  const tp = norm(mad(t0, a1, -dot(t0, a1))),
    tq = norm(mad(t1, a1, -dot(t1, a1)));
  const roll = Math.atan2(dot(cross(tp, tq), a1), dot(tp, tq));
  const R = (v) => rot(r1(v), a1, roll),
    sc = eye.r / e.radius;
  return { s, c0: e.center, r0: e.radius, c1, R, sc, map: (p) => mad(c1, R(sub(p, e.center)), sc) };
}

function carryStock(ctx, A, XF) {
  const { m, spec, base } = ctx,
    mir = (p, s) => [p[0], p[1], p[2] * s];
  spec.eyes = base.eyes.map((e, i) => {
    const { s, c1, R, sc, map } = XF[i];
    for (const kd of [1, 2, 6])
      for (const v of ctx.verts(kd, s)) {
        m.pos.set(map(g3(base.pos, v)), 3 * v);
        m.nrm.set(R(g3(base.nrm, v)), 3 * v);
        m.blink.set(mul(R(g3(m.blink, v)), sc), 3 * v);
        m.comb.set(R(g3(m.comb, v)), 3 * v);
      }
    return {
      ...e,
      center: c1,
      radius: e.radius * sc,
      irisR: e.irisR * sc,
      depth: e.depth * sc,
      bulge: e.bulge * sc,
      pupil: e.pupil.map((v) => v * sc),
      gaze: R(e.gaze),
      up: R(e.up),
      tangent: R(e.tangent),
      open: { ...e.open, axis: R(e.open.axis) },
    };
  });
  const nv = ctx.verts(3),
    tip0 = nv.reduce((a, b) => (base.pos[3 * b] > base.pos[3 * a] ? b : a));
  const T0 = g3(base.pos, tip0);
  T0[2] = 0;
  const ns = A.nose.width / base.nose.size,
    mv = (p) => mad(A.nose.tip, sub(p, T0), ns);
  for (const v of nv) m.pos.set(mv(g3(base.pos, v)), 3 * v);
  const dn = sub(mv(base.nose.center), base.nose.center);
  spec.nose = { ...base.nose, center: mv(base.nose.center), size: base.nose.size * ns };
  spec.marks = { ...spec.marks, nose: add(base.marks.nose, dn), mouth: A.mouth };
  for (const s of [1, -1]) {
    const vs = ctx.verts(4, s);
    let x0 = 9,
      x1 = -9;
    for (const v of vs) {
      x0 = Math.min(x0, base.pos[3 * v]);
      x1 = Math.max(x1, base.pos[3 * v]);
    }
    const B = 31,
      acc = Array.from({ length: B }, () => [0, 0, 0, 0]),
      bi = (v) => Math.min(B - 1, (((base.pos[3 * v] - x0) / (x1 - x0)) * B) | 0);
    for (const v of vs) {
      const b = bi(v);
      for (let c = 0; c < 3; c++) acc[b][c] += base.pos[3 * v + c];
      acc[b][3]++;
    }
    for (const v of vs) {
      const t = (x1 - base.pos[3 * v]) / (x1 - x0),
        b = acc[bi(v)],
        c = b.slice(0, 3).map((q) => q / b[3]);
      const f = t * (A.lip.length - 1),
        i = Math.min(A.lip.length - 2, f | 0),
        p = A.lip[i].map((q, k) => mix(q, A.lip[i + 1][k], f - i));
      const off = sub(g3(base.pos, v), c);
      m.pos.set([p[0] + off[0] * 0.3, p[1] + off[1] * 1.4, s * (p[2] + 0.0008) + off[2] * 0.6], 3 * v);
    }
  }
  for (const s of [1, -1]) {
    const vs = ctx.verts(5, s),
      b0 = spec.bones[ctx.BI[s > 0 ? 'earR1' : 'earL1']].head;
    const t0 = g3(
      base.pos,
      vs.reduce((a, b) => (base.pos[3 * b + 1] > base.pos[3 * a + 1] ? b : a)),
    );
    const d = sub(mir(A.ear.tip, s), t0),
      L0 = len(sub(t0, b0)),
      ax0 = norm(sub(t0, b0));
    for (const v of vs) {
      const q = sub(g3(base.pos, v), b0),
        h = cl(dot(q, ax0) / L0);
      m.pos.set(mad(g3(base.pos, v), d, 0.3 + 0.7 * h), 3 * v);
    }
  }
  const Wh = spec.whiskers;
  if (Wh) {
    Wh.pos = Wh.pos.slice();
    for (let s = 0; s < Wh.count; s++) {
      const v = m.index[3 * Wh.tri[s]],
        d = sub(g3(m.pos, v), g3(base.pos, v));
      for (let i = 0; i < Wh.k; i++) for (let k = 0; k < 3; k++) Wh.pos[3 * (s * Wh.k + i) + k] += d[k];
    }
  }
}

export function seatEyes(ctx, nb = ctx.range(0)[0].i1) {
  const { m } = ctx;
  for (const e of ctx.spec.eyes) {
    let up = norm(cross(e.open.axis, e.tangent));
    if (up[1] < 0) up = mul(up, -1);
    const hw = e.radius * Math.sin(e.open.halfW),
      hu = e.radius * Math.sin(e.open.up),
      hd = e.radius * Math.sin(e.open.down);
    for (let v = 0; v < nb; v++) {
      if (ctx.w[v] < 0.5) continue;
      const q = sub(g3(m.pos, v), e.center);
      if (len(q) > 0.05) continue;
      const a = dot(q, e.open.axis),
        x = dot(q, e.tangent),
        y = dot(q, up);
      const r = Math.hypot(x / (hw + 0.001), y / ((y > 0 ? hu : hd) + 0.0025));
      if (r > 2.6) continue;
      const rr = Math.min(Math.hypot(x, y), e.radius * 0.97),
        rim = Math.sqrt(e.radius * e.radius - rr * rr);
      const seat = rim + 0.0012 + Math.max(0, Math.hypot(x, y) - e.radius) * 0.3;
      const aa = r < 1 ? mix(-e.radius * 0.4, seat, ss(0.6, 1.05, r)) : mix(seat, a, ss(1.05, 2.6, r));
      m.pos.set(mad(mad(mad(e.center, e.tangent, x), up, y), e.open.axis, r < 1 ? Math.min(a, aa) : aa), 3 * v);
    }
  }
}

export function groomDefault(ctx, o = {}) {
  const { m, C, K, base, A } = ctx;
  if (!A) return;
  const nb = ctx.range(0)[0].i1,
    kMax = o.kMax ?? 1.8;
  const D = new Float32Array(3 * ctx.n);
  for (let i = 0; i < 3 * nb; i++) D[i] = m.pos[i] - base.pos[i];
  const H = new Float32Array(ctx.n),
    Cn = new Float32Array(ctx.n),
    list = [];
  for (const s of ctx.strands[0]) {
    const v = m.index[3 * C.tri[s]];
    if (ctx.own[s] || ctx.w[v] <= 0) continue;
    list.push(s);
    const n0 = g3(C.nrm, s),
      t = sub(g3(C.pos, K * s + K - 1), g3(C.pos, K * s));
    H[v] += Math.max(0.0003, dot(t, n0));
    Cn[v]++;
  }
  const Hs = ctx.smooth(H, 1, 16, 0.6),
    Cs = ctx.smooth(Cn, 1, 16, 0.6);
  for (const s of list) {
    const w = interp(ctx, ctx.w, s, 1)[0];
    const d = interp(ctx, D, s),
      n0 = g3(C.nrm, s),
      n1 = norm(interp(ctx, m.nrm, s)),
      R = rotTo(norm(interp(ctx, base.nrm, s)), n1);
    const h0 = Math.max(0.0006, interp(ctx, Hs, s, 1)[0] / Math.max(1e-4, interp(ctx, Cs, s, 1)[0]));
    const h1 = interp(ctx, A.depth, s, 1)[0];
    const k = mix(1, cl((h1 * 0.55) / h0, 0.7, kMax), w),
      kt = cl(Math.pow(k, 0.7), 0.8, 1.5);
    const r0 = g3(C.pos, K * s),
      r1 = add(r0, d);
    for (let i = 0; i < K; i++) {
      const q = sub(g3(C.pos, K * s + i), r0),
        h = dot(q, n0),
        t = mad(q, n0, -h);
      C.pos.set(add(r1, R(add(mul(t, kt), mul(n0, h * k)))), 3 * (K * s + i));
    }
    C.nrm.set(norm(R(n0)), 3 * s);
    ctx.own[s] = 1;
  }
}
