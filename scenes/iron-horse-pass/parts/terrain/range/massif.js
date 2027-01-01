//
//
import { rand, clamp, mix } from './rutil.js';
import { F32, ss } from './grid.js';

//
//
//
//
//
export const KINDS = {
  horn: {
    s: 1.6,
    s2: 1.5,
    knee: 600,
    low: 0.9,
    rib: 400,
    ribFall: 0.62,
    ribS: 1.8,
    ribLen: 1000,
    tooth: 90,
    pitch: 280,
    sub: 0.5,
    flute: 0.45,
    face: 0.9,
    ledge: 0.3,
    rock: 1.8,
    hard: 0.85,
  },
  saw: {
    s: 1.35,
    s2: 1.25,
    knee: 550,
    low: 0.85,
    rib: 360,
    ribFall: 0.55,
    ribS: 1.5,
    ribLen: 1000,
    tooth: 200,
    pitch: 300,
    sub: 0.5,
    flute: 0.85,
    face: 0.4,
    ledge: 0.3,
    rock: 1.6,
    hard: 0.7,
  },
  ice: {
    s: 1.05,
    s2: 1.15,
    knee: 550,
    low: 0.75,
    rib: 550,
    ribFall: 0.55,
    ribS: 1.2,
    ribLen: 1200,
    tooth: 80,
    pitch: 420,
    sub: 0.25,
    flute: 0.55,
    face: 0.6,
    ledge: 0.4,
    rock: 1.4,
    hard: 0.6,
  },
  tower: {
    s: 2.2,
    s2: 2.0,
    knee: 300,
    low: 0.75,
    rib: 340,
    ribFall: 0.7,
    ribS: 2.0,
    ribLen: 700,
    tooth: 200,
    pitch: 280,
    sub: 0.5,
    flute: 0.9,
    face: 0.5,
    ledge: 1.0,
    rock: 2.0,
    hard: 0.95,
  },
  ridge: {
    s: 1.3,
    s2: 1.15,
    knee: 550,
    low: 0.82,
    rib: 440,
    ribFall: 0.55,
    ribS: 1.4,
    ribLen: 1100,
    tooth: 130,
    pitch: 320,
    sub: 0.5,
    flute: 0.65,
    face: 0.6,
    ledge: 0.5,
    rock: 1.55,
    hard: 0.7,
  },
  scarp: {
    s: 1.7,
    s2: 0.75,
    knee: 450,
    low: 0.8,
    rib: 460,
    ribFall: 0.58,
    ribS: 1.5,
    ribLen: 1000,
    tooth: 90,
    pitch: 380,
    sub: 0.5,
    flute: 0.7,
    face: 0.6,
    ledge: 0.8,
    rock: 1.6,
    hard: 0.75,
  },
};

//
function serrate(L, K, R, amt) {
  const out = [L[0].slice()];
  let sign = R() < 0.5 ? 1 : -1;
  for (let s = 0; s < L.length - 1; s++) {
    const a = L[s],
      b = L[s + 1],
      len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.round(len / (K.pitch * (K.irregular ? 0.6 + 1.4 * R() : 0.8 + 0.4 * R()))));
    const px = -(b[1] - a[1]) / len,
      pz = (b[0] - a[0]) / len;
    for (let q = 1; q < n; q++) {
      const u = (q + 0.5 * (R() - 0.5)) / n;
      const off = (R() - 0.5) * K.pitch * 0.35;
      sign = R() < 0.8 ? -sign : sign;
      const dy = amt * sign * (0.35 + 0.9 * R()) * (sign > 0 ? 0.8 : 1);
      out.push([mix(a[0], b[0], u) + px * off, mix(a[1], b[1], u) + pz * off, mix(a[2], b[2], u) + dy, sign]);
    }
    out.push(b.slice());
  }
  return out;
}

function makeRib(x, z, y, ang, len, fall, R, segs = 3, wob = 0.35, top = 1.1) {
  const P = [[x, z, y]];
  for (let q = 0; q < segs; q++) {
    const l = (len / segs) * (0.75 + 0.5 * R());
    ang += (R() - 0.5) * 2 * wob;
    //
    const f = fall * (q === 0 ? top : q === segs - 1 ? 1.3 : 0.9) * (0.55 + 0.9 * R());
    x += Math.cos(ang) * l;
    z += Math.sin(ang) * l;
    y -= f * l;
    P.push([x, z, y]);
  }
  return P;
}

//
export function skeleton(m, R) {
  const K = { ...KINDS[m.kind], ...m };
  const ridges = [];
  const add = (P, sL, sR, o) => ridges.push({ P, sL, sR, knee: K.knee, low: K.low, shelf: 0, ...o });
  const sAvg = 0.5 * (K.s + K.s2);
  const spawn = (P, sL, sR, level, spacing, lenK) => {
    for (const side of [1, -1]) {
      const sl = side > 0 ? sL : sR;
      let next = spacing * (0.2 + 0.6 * R()),
        acc = 0;
      for (let s = 0; s < P.length - 1; s++) {
        const a = P[s],
          b = P[s + 1],
          len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        while (next < acc + len) {
          const u = (next - acc) / len;
          next += spacing * (K.irregular ? 0.5 + 2.2 * R() * R() : 0.55 + 1.0 * R());
          const x = mix(a[0], b[0], u),
            z = mix(a[1], b[1], u),
            y = mix(a[2], b[2], u);
          if (y < (K.ribMin || 900)) continue;
          const dir = Math.atan2(b[1] - a[1], b[0] - a[0]);
          const grade = (b[2] - a[2]) / len;
          //
          const ang = dir + side * (1.5708 + clamp(grade, -0.8, 0.8) * 0.7 + (R() - 0.5) * (K.irregular ? 1.5 : 0.7));
          const rl =
            K.ribLen *
            lenK *
            (K.irregular ? 0.35 + 1.6 * R() * R() : 0.5 + 0.9 * R()) *
            (K.ribMin ? 0.9 : clamp((y - 400) / 1400, 0.45, 1.2));
          const fall = sl * K.ribFall * (K.irregular ? 0.65 + 0.7 * R() : 0.8 + 0.4 * R());
          //
          const drop0 = R() < (K.face || 0) * 0.6 ? 150 + 300 * R() : 0;
          const Q = makeRib(
            x + Math.cos(ang) * drop0,
            z + Math.sin(ang) * drop0,
            y - 10 - drop0 * sl * 0.95,
            ang,
            rl,
            fall,
            R,
            level ? 2 : 4,
            K.irregular ? 0.55 : 0.35,
          );
          const rs = K.ribS * (0.85 + 0.3 * R()) * (sl < 0.9 ? 0.75 : 1);
          add(Q, rs * (0.8 + 0.4 * R()), rs * (0.8 + 0.4 * R()), {
            knee: K.ribKnee || 450,
            low: Math.max(K.low, 0.9),
            reach: 600 * lenK + 150,
            cap0: 2.5,
            lvl: level + 1,
          });
          if (!level && R() < K.sub) spawn(Q, rs, rs, 1, spacing * 0.7, 0.45);
        }
        acc += len;
      }
    }
  };
  (m.lines || []).forEach((L, i) => {
    const P = serrate(L, K, R, K.tooth * (i ? 0.7 : 1));
    const sL = i ? sAvg : K.s,
      sR = i ? sAvg : K.s2;
    add(P, sL, sR, { reach: 2200, shelf: i ? 0 : K.shelf || 0, lvl: 0 });
    spawn(P, sL, sR, 0, K.rib, 1);
  });
  //
  //
  for (const A of m.arms || []) {
    const Q = A.P || A,
      P = serrate(Q, K, R, A.tooth ?? K.tooth * 0.8);
    const a = A.sL ?? (K.armS || sAvg) * (0.9 + 0.2 * R()),
      b = A.sR ?? (K.armS || sAvg) * (0.9 + 0.2 * R());
    add(P, a, b, { reach: 2400, knee: A.knee || K.knee, low: K.low, cap0: 2.4, lvl: 0 });
    spawn(P, a, b, 0, K.rib * (A.ribs || 0.9), 0.9);
  }
  for (const [Q, a, b] of m.walls || []) {
    const P = Q;
    add(P, a, b, { reach: 2400, knee: 1200, low: 0.9, cap0: 2.6, lvl: 0 });
  }
  for (const Q of m.spurs || []) {
    const P = serrate(Q, K, R, K.tooth * 0.6),
      a = K.spurS * (0.8 + 0.45 * R()),
      b = K.spurS * (0.8 + 0.45 * R());
    add(P, a, b, { reach: 1300, knee: 800, cap0: 2, lvl: 0 });
    spawn(P, a, b, 1, K.rib * 0.8, 0.6);
  }
  //
  for (const A of m.aretes || []) {
    const P = serrate(A.P, { ...K, pitch: A.pitch || 300 }, R, A.tooth ?? 40);
    add(P, A.sL, A.sR, { reach: 2600, knee: A.knee || 700, low: A.low || 0.8, cap0: A.cap || 0, lvl: 0 });
    if (A.ribs !== 0) spawn(P.slice(A.skip || 0), A.sL, A.sR, 0, K.rib * (A.ribs || 1), 0.9);
  }
  //
  for (const [x, z, y, rot, nA = 4, o = {}] of m.peaks || []) {
    const sl = o.s || K.s,
      len = o.len || 1300,
      fall = o.fall || 0.62;
    for (let q = 0; q < nA; q++) {
      const jit = 0.35 * (R() - 0.5),
        ang = o.angs ? o.angs[q] : rot + ((q + jit) * 6.2832) / nA;
      const l = len * (0.7 + 0.6 * R()),
        fk = 0.8 + 0.4 * R();
      const P = makeRib(
        x,
        z,
        y,
        ang,
        o.angs ? len : l,
        sl * fall * (o.angs ? 1 : fk),
        R,
        5,
        o.angs ? 0.12 : 0.22,
        1.35,
      );
      const rs = sl * (0.9 + 0.2 * R());
      add(P, rs, rs * (0.9 + 0.2 * R()), { reach: 2100, cap0: sl * 1.3, lvl: 0 });
      spawn(P, rs, rs, 0, K.rib * (o.ribK || 1), 0.8);
    }
  }
  return { K, ridges };
}

//
function wedge(G, H, a, b, r, floor) {
  const { n, x0, cell, wx, wz, pad } = G;
  const ex = b[0] - a[0],
    ez = b[1] - a[1],
    L = Math.hypot(ex, ez) || 1,
    ux = ex / L,
    uz = ez / L;
  const g = (b[2] - a[2]) / L,
    top = Math.max(a[2], b[2]);
  if (top < floor) return;
  const sL = r.sL,
    sR = r.sR,
    kn = r.knee,
    lo = r.low,
    sh = r.shelf;
  const capA = r.capA,
    capB = r.capB;
  const reachOf = (s) => {
    const D = top - floor;
    return sh + (D < s * kn ? D / s : kn + (D - s * kn) / Math.min(lo, s));
  };
  const rr = Math.min(r.reach, Math.max(reachOf(sL), reachOf(sR))),
    fade = rr * 0.6,
    fk = 2.5;
  const endR = Math.min(rr, (top - floor) / Math.min(capA, capB));
  const bx0 = Math.min(a[0], b[0]) - rr - pad,
    bx1 = Math.max(a[0], b[0]) + rr + pad,
    bz0 = Math.min(a[1], b[1]) - rr - pad,
    bz1 = Math.max(a[1], b[1]) + rr + pad;
  const ic = 1 / cell;
  const i0 = Math.max(0, ((bx0 - x0) * ic) | 0),
    i1 = Math.min(n - 1, ((bx1 - x0) * ic) | 0),
    j0 = Math.max(0, ((bz0 - x0) * ic) | 0),
    j1 = Math.min(n - 1, ((bz1 - x0) * ic) | 0);
  const bb = G.bb;
  if (bb) {
    if (i0 < bb[0]) bb[0] = i0;
    if (i1 > bb[1]) bb[1] = i1;
    if (j0 < bb[2]) bb[2] = j0;
    if (j1 > bb[3]) bb[3] = j1;
  }
  const loL = Math.min(lo, sL),
    loR = Math.min(lo, sR),
    kL = (sL - loL) * kn,
    kR = (sR - loR) * kn;
  const ay = a[2],
    by = b[2],
    ax = a[0],
    az = a[1];
  for (let j = j0; j <= j1; j++)
    for (let i = i0, k = j * n + i0; i <= i1; i++, k++) {
      const px = wx[k] - ax,
        pz = wz[k] - az;
      const t = px * ux + pz * uz;
      if (t < -endR || t > L + endR) continue;
      let c = pz * ux - px * uz;
      let s, l2, kk;
      if (c >= 0) {
        s = sL;
        l2 = loL;
        kk = kL;
      } else {
        c = -c;
        s = sR;
        l2 = loR;
        kk = kR;
      }
      if (c > rr) continue;
      let base,
        e = 0;
      if (t < 0) {
        base = ay;
        e = -t * capA;
      } else if (t > L) {
        base = by;
        e = (t - L) * capB;
      } else base = ay + g * t;
      if (base - e <= H[k]) continue;
      let d;
      if (sh > 0) {
        const o = c - sh;
        d = o < 0 ? 0.3 * c : 0.3 * sh + (o < kn ? s * o : kk + l2 * o);
      } else d = c < kn ? s * c : kk + l2 * c;
      if (e > 0) {
        const m = 0.72 * (d + e);
        d = d > e ? d : e;
        if (m > d) d = m;
      }
      if (c > fade) d += (c - fade) * fk;
      const v = base - d;
      if (v > H[k]) H[k] = v;
    }
}

export const ATTR = ['rock', 'hard', 'tone', 'snow', 'glac', 'flute', 'face', 'ledge', 'warm', 'coul'];

//
//
export function buildMassifs(list, n, x0, cell, seed, warp, prev = null, kept = null) {
  const N = n * n,
    H = F32(N).fill(-500),
    own = new Int16Array(N).fill(-1),
    loc = F32(N),
    cir = F32(N);
  const wx = F32(N),
    wz = F32(N);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      wx[k] = x0 + i * cell + warp[0][k];
      wz[k] = x0 + j * cell + warp[1][k];
    }
  const G = { n, x0, cell, wx, wz, pad: 120, bb: prev ? [n, -1, n, -1] : null };
  const params = [];
  if (prev)
    for (let k = 0; k < N; k++) {
      const o = prev.own[k];
      if (o >= 0 && kept(o)) {
        H[k] = prev.H[k];
        own[k] = o;
        cir[k] = prev.cir[k];
      }
    }
  list.forEach((m, mi) => {
    if (!m) {
      params.push(prev.params[mi]);
      return;
    }
    const R = rand(seed * 31 + 1000 + mi * 7);
    const { K, ridges } = skeleton(m, R);
    params.push({ rock: 1.5, hard: 0.7, tone: 0.4, snow: 0, glac: 0.5, warm: 0.3, coul: 0, ...K });
    if (prev) {
      const bb = G.bb;
      bb[0] = bb[2] = n;
      bb[1] = bb[3] = -1;
    } else loc.fill(-500);
    for (const r of ridges) {
      const P = r.P,
        cap = 0.5 * (r.sL + r.sR);
      for (let s = 0; s < P.length - 1; s++) {
        r.capA = s === 0 && r.cap0 ? r.cap0 : cap * 1.05;
        r.capB = cap * (s === P.length - 2 ? 1.0 : 1.05);
        wedge(
          G,
          loc,
          P[s],
          P[s + 1],
          r,
          K.floor !== undefined ? K.floor : K.irregular ? (r.lvl ? 800 : 650) : r.lvl ? 600 : 400,
        );
      }
    }
    //
    for (const [cx, cz, rad, fl, ox, oz] of m.cirques || []) {
      const ol = Math.hypot(ox, oz),
        ux = ox / ol,
        uz = oz / ol,
        E = rad * 3;
      const i0 = clamp(((cx - E - x0) / cell) | 0, 0, n - 1),
        i1 = clamp(((cx + E - x0) / cell) | 0, 0, n - 1);
      const j0 = clamp(((cz - E - x0) / cell) | 0, 0, n - 1),
        j1 = clamp(((cz + E - x0) / cell) | 0, 0, n - 1);
      if (prev) {
        const bb = G.bb;
        bb[0] = Math.min(bb[0], i0);
        bb[1] = Math.max(bb[1], i1);
        bb[2] = Math.min(bb[2], j0);
        bb[3] = Math.max(bb[3], j1);
      }
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const k = j * n + i,
            dx = wx[k] - cx,
            dz = wz[k] - cz,
            al = dx * ux + dz * uz,
            ac = -dx * uz + dz * ux;
          const back = Math.max(0, -al),
            fwd = Math.max(0, al),
            q = Math.sqrt(ac * ac + back * back) / rad;
          if (q > 2.5) continue;
          const bowl = fl - 0.3 * fwd - 0.0004 * fwd * fwd + 0.25 * rad * q * q;
          const cut =
            bowl + (q > 0.75 ? (q - 0.75) * rad * (K.irregular ? 1.15 : 1.4) : 0) + 1.0 * Math.max(0, fwd - 1.2 * rad);
          if (cut < loc[k]) loc[k] = cut;
          //
          const fill = bowl - 0.6 * Math.max(0, fwd - 0.5 * rad) - (q > 0.9 ? (q - 0.9) * rad * 1.2 : 0);
          if (fill > loc[k]) loc[k] = fill;
          const w = (1 - ss(0.7, 1.05, q)) * (1 - ss(0.8 * rad, 1.4 * rad, fwd));
          if (w > cir[k]) cir[k] = w;
        }
    }
    if (prev) {
      const bb = G.bb;
      for (let j = bb[2]; j <= bb[3]; j++)
        for (let i = bb[0], k = j * n + i; i <= bb[1]; i++, k++) {
          if (loc[k] > H[k]) {
            H[k] = loc[k];
            own[k] = mi;
          }
          loc[k] = -500;
        }
    } else
      for (let k = 0; k < N; k++)
        if (loc[k] > H[k]) {
          H[k] = loc[k];
          own[k] = mi;
        }
  });
  return { H, own, cir, params };
}
