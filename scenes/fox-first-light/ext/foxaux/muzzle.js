import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  dist,
  norm,
  mix,
  mix3,
  clamp as cl,
  ss,
  gs,
  perp,
  rng,
  noise,
  curve,
  g3,
  ihash,
} from './v3.js';
import { makeFrame } from './frame.js';

export const DEF = {
  noseSize: 0.92,
  noseW: 1,
  noseH: 1,
  noseShift: [0, 0],
  noseTilt: 0,
  taper: 0.42,
  square: 2.5,
  dome: 0.5,
  flat: 3.0,
  overhang: 1.6,
  reach: 2.5,
  reachTop: 1.5,
  proud: 0.6,
  fit: 1,
  protrude: 2.0,
  sit: 0.25,
  nostril: 1,
  nostrilDeep: 3.0,
  nostrilAt: [0.4, 0.05],
  slit: 1,
  wing: 1,
  groove: 1,
  philtrum: 0.6,
  leather: [0.02, 0.019, 0.02],
  wet: 0.5,
  wetPatch: 1,
  relief: 0.8,
  cell: 0.6,
  noseGain: 1,
  seat: 1,
  noseFur: 1,
  lipLen: 1,
  lipShift: 0,
  lipThick: 3.4,
  lipSoft: 1,
  lipDark: 1.9,
  lipFront: 0.55,
  lipEnd: 0.88,
  lipBreak: 1,
  lipOver: 1,
  lipShade: 0.35,
  lipOpen: 0.5,
  lipStrip: 0.45,
  lipCol: [0.06, 0.05, 0.047],
  lipTint: 0.5,
  whiskers: 14,
  rows: 4,
  wLen: 0.95,
  wSweep: 1,
  wDroop: 1,
  wSpread: 1,
  wCurve: 1,
  wWidth: 0.26,
  wTaper: 0.25,
  wCol: [0.028, 0.024, 0.022],
  wPale: 0.12,
  wGloss: 0.9,
  wAt: [0.5, 0.8],
  wHigh: [7, 20],
  brow: 3,
  cheek: 2,
  chin: 4,
  seed: 7,
};
export const VARIANTS = {
  b: {
    square: 2.9,
    flat: 3.0,
    taper: 0.52,
    nostril: 1.1,
    groove: 1.2,
    lipThick: 3.0,
    lipDark: 2.3,
    lipFront: 0.75,
    lipEnd: 0.93,
    lipBreak: 0.7,
    wLen: 1.05,
    wSweep: 1.2,
    rows: 5,
    whiskers: 16,
  },
};

const D2R = Math.PI / 180;
const h1 = (a, b = 0) => ihash(a | 0, b | 0, 977) / 4294967296;

function skinOf(ctx, F, u0) {
  const { m } = ctx,
    I = m.index,
    nb = ctx.range(0)[0]?.i1 ?? ctx.n;
  const x0 = F.toRest([u0 - 20, 0, 0])[0];
  const S = new Map(),
    T = [];
  const sk = (v) => {
    let q = S.get(v);
    if (!q) S.set(v, (q = F.toSkull(g3(m.pos, v))));
    return q;
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t];
    if (ctx.part[a] || m.pos[3 * a] < x0) continue;
    if (sk(a)[0] < u0) continue;
    T.push(t / 3);
  }
  const cell = 6,
    G = new Map(),
    key = (i, j, k) => (i + 200) * 160000 + (j + 200) * 400 + k + 200;
  const P = new Float64Array(9 * T.length);
  T.forEach((t, n) => {
    let c = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const q = sk(I[3 * t + k]);
      P.set(q, 9 * n + 3 * k);
      c = add(c, q);
    }
    const id = key(Math.floor(c[0] / 3 / cell), Math.floor(c[1] / 3 / cell), Math.floor(c[2] / 3 / cell));
    let L = G.get(id);
    if (!L) G.set(id, (L = []));
    L.push(n);
  });
  const out = { d: 0, p: [0, 0, 0], b: [0, 0, 0] };
  function closest(n, p) {
    const o = 9 * n,
      ax = P[o],
      ay = P[o + 1],
      az = P[o + 2];
    const abx = P[o + 3] - ax,
      aby = P[o + 4] - ay,
      abz = P[o + 5] - az,
      acx = P[o + 6] - ax,
      acy = P[o + 7] - ay,
      acz = P[o + 8] - az;
    const apx = p[0] - ax,
      apy = p[1] - ay,
      apz = p[2] - az;
    const d1 = abx * apx + aby * apy + abz * apz,
      d2 = acx * apx + acy * apy + acz * apz;
    const bpx = apx - abx,
      bpy = apy - aby,
      bpz = apz - abz,
      d3 = abx * bpx + aby * bpy + abz * bpz,
      d4 = acx * bpx + acy * bpy + acz * bpz;
    const cpx = apx - acx,
      cpy = apy - acy,
      cpz = apz - acz,
      d5 = abx * cpx + aby * cpy + abz * cpz,
      d6 = acx * cpx + acy * cpy + acz * cpz;
    let v, w;
    const vc = d1 * d4 - d3 * d2,
      vb = d5 * d2 - d1 * d6,
      va = d3 * d6 - d5 * d4;
    if (d1 <= 0 && d2 <= 0) {
      v = 0;
      w = 0;
    } else if (d3 >= 0 && d4 <= d3) {
      v = 1;
      w = 0;
    } else if (d6 >= 0 && d5 <= d6) {
      v = 0;
      w = 1;
    } else if (vc <= 0 && d1 >= 0 && d3 <= 0) {
      v = d1 / (d1 - d3);
      w = 0;
    } else if (vb <= 0 && d2 >= 0 && d6 <= 0) {
      v = 0;
      w = d2 / (d2 - d6);
    } else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
      w = (d4 - d3) / (d4 - d3 + (d5 - d6));
      v = 1 - w;
    } else {
      const den = 1 / (va + vb + vc);
      v = vb * den;
      w = vc * den;
    }
    const x = ax + abx * v + acx * w,
      y = ay + aby * v + acy * w,
      z = az + abz * v + acz * w;
    out.d = Math.sqrt((x - p[0]) ** 2 + (y - p[1]) ** 2 + (z - p[2]) ** 2);
    out.p[0] = x;
    out.p[1] = y;
    out.p[2] = z;
    out.b[0] = 1 - v - w;
    out.b[1] = v;
    out.b[2] = w;
    return out;
  }
  function near(p) {
    const i = Math.floor(p[0] / cell),
      j = Math.floor(p[1] / cell),
      k = Math.floor(p[2] / cell);
    let best = -1,
      bd = 1e9,
      bp = null,
      bb = null;
    for (let r = 0; r < 8; r++) {
      if (best >= 0 && (r - 1) * cell > bd) break;
      for (let a = -r; a <= r; a++)
        for (let b = -r; b <= r; b++)
          for (let c = -r; c <= r; c++) {
            if (Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) !== r) continue;
            const L = G.get(key(i + a, j + b, k + c));
            if (!L) continue;
            for (const n of L) {
              const o = closest(n, p);
              if (o.d < bd) {
                bd = o.d;
                best = n;
                bp = o.p.slice();
                bb = o.b.slice();
              }
            }
          }
    }
    if (best < 0) return { p: p.slice(), n: [0, 0, p[2] < 0 ? -1 : 1], tri: T[0] ?? 0, b: [0.34, 0.33, 0.33], d: 0 };
    const t = T[best];
    let nn = [0, 0, 0];
    for (let q = 0; q < 3; q++) nn = mad(nn, g3(m.nrm, I[3 * t + q]), bb[q]);
    return { p: bp, n: norm(F.dirSkull(nn)), tri: t, b: bb, d: bd };
  }
  return {
    near,
    verts: [...S.keys()].filter((v) => S.get(v)[0] >= u0),
    sk: (v) => sk(v),
    refresh() {
      S.clear();
      T.forEach((t, n) => {
        for (let k = 0; k < 3; k++) P.set(sk(I[3 * t + k]), 9 * n + 3 * k);
      });
    },
    nb,
  };
}

function renormSet(ctx, set) {
  if (!set.size) return;
  const { m } = ctx,
    I = m.index,
    acc = new Map();
  for (const v of set) acc.set(v, [0, 0, 0]);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    if (!acc.has(a) && !acc.has(b) && !acc.has(c)) continue;
    const A = g3(m.pos, a),
      n = cross(sub(g3(m.pos, b), A), sub(g3(m.pos, c), A));
    for (const v of [a, b, c]) {
      const o = acc.get(v);
      if (o) {
        o[0] += n[0];
        o[1] += n[1];
        o[2] += n[2];
      }
    }
  }
  let sg = 0;
  for (const [v, n] of acc) sg += dot(n, g3(m.nrm, v));
  sg = sg < 0 ? -1 : 1;
  for (const [v, n] of acc) if (len(n) > 0) m.nrm.set(norm(mul(n, sg)), 3 * v);
}

function trisOf(m, r) {
  const T = [],
    I = m.index;
  for (let t = 0; t < I.length; t += 3) if (I[t] >= r.i0 && I[t] < r.i1) T.push(t / 3);
  return T;
}
function gridFor(nv, nt, want) {
  let best = null;
  for (let C = 8; C <= 200; C += 2) {
    if ((nt / 2) % C) continue;
    const R = nt / 2 / C + 1;
    if (R * C > nv || R < 4) continue;
    const e = Math.abs(Math.log(C / want));
    if (!best || e < best.e) best = { R, C, e };
  }
  return best;
}
function layGrid(m, r, T, R, C, closed, flip) {
  const I = m.index;
  let n = 0;
  const put = (a, b, c) => {
    const t = 3 * T[n++];
    I[t] = r.i0 + a;
    I[t + 1] = r.i0 + (flip ? c : b);
    I[t + 2] = r.i0 + (flip ? b : c);
  };
  const CC = closed ? C : C - 1;
  for (let i = 0; i < R - 1; i++)
    for (let j = 0; j < CC; j++) {
      const a = i * C + j,
        b = i * C + ((j + 1) % C),
        c = a + C,
        d = b + C;
      put(a, c, b);
      put(b, c, d);
    }
  while (n < T.length) put(0, 0, 0);
}
function gridNormals(m, r, T) {
  const I = m.index,
    nv = r.i1 - r.i0,
    N = new Float64Array(3 * nv);
  for (const t of T) {
    const a = I[3 * t],
      b = I[3 * t + 1],
      c = I[3 * t + 2],
      A = g3(m.pos, a),
      n = cross(sub(g3(m.pos, b), A), sub(g3(m.pos, c), A));
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) N[3 * (v - r.i0) + k] += n[k];
  }
  return N;
}
function bindHead(ctx, v) {
  const { m } = ctx;
  for (let k = 0; k < 4; k++) {
    m.boneIdx[4 * v + k] = k ? 0 : ctx.BI.head;
    m.boneW[4 * v + k] = k ? 0 : 1;
  }
  if (ctx.dom) ctx.dom[v] = ctx.BI.head;
  if (m.blink) m.blink.fill(0, 3 * v, 3 * v + 3);
}

function anatomy(ctx) {
  const A = ctx.A || {},
    F = A.F || makeFrame(ctx.P?.frame),
    S = (p) => F.toSkull(p),
    { m, spec } = ctx;
  let nose = A.nose;
  if (!nose?.c) {
    const vs = ctx.verts(3);
    let tip = [-1e9, 0, 0],
      w = 0,
      lo = 1e9,
      hi = -1e9;
    for (const v of vs) {
      const q = S(g3(m.pos, v));
      if (q[0] > tip[0]) tip = q;
      w = Math.max(w, Math.abs(q[2]));
      lo = Math.min(lo, q[1]);
      hi = Math.max(hi, q[1]);
    }
    const cv = (lo + hi) / 2;
    nose = {
      c: F.toRest([tip[0] - 8, cv, 0]),
      tip: F.toRest([tip[0], cv + 1, 0]),
      fwd: F.dirRest(norm([1, -0.15, 0])),
      up: F.dirRest(norm([0.15, 1, 0])),
      width: 2 * w * F.mm,
      height: (hi - lo) * F.mm,
    };
  }
  let lip =
    Array.isArray(A.lip) && A.lip.length > 1
      ? A.lip.map((p) => {
          const q = S(p);
          return [q[0], q[1], Math.abs(q[2])];
        })
      : null;
  if (!lip) {
    const vs = ctx.verts(4, 1),
      P = [];
    for (let i = 0; i + 2 < vs.length; i += 3) P.push(S(g3(m.pos, vs[i + 1])));
    P.sort((a, b) => b[0] - a[0]);
    lip = P.filter((_, i) => i % 3 === 0 || i === P.length - 1);
    if (lip.length < 2)
      lip = [
        [160, -2, 0],
        [150, -6, 10],
        [125, -10, 15],
        [98, -12, 22],
      ];
    if (lip[0][2] > 1) lip.unshift([lip[0][0] + 1, lip[0][1], 0]);
  }
  if (lip[0][0] < lip[lip.length - 1][0]) lip.reverse();
  let eye;
  if (A.eye?.c)
    eye = {
      c: S(A.eye.c),
      inner: S(A.eye.inner || A.eye.c),
      outer: S(A.eye.outer || A.eye.c),
      r: (A.eye.r || 0.011) / F.mm,
    };
  else {
    const e = spec.eyes.find((e) => e.center[2] > 0) || spec.eyes[0],
      c = S(e.center),
      r = e.radius / F.mm;
    eye = { c, inner: add(c, [r * 0.8, -2, -3]), outer: add(c, [-r * 0.3, 2, r]), r };
  }
  for (const k of ['c', 'inner', 'outer']) eye[k] = [eye[k][0], eye[k][1], Math.abs(eye[k][2])];
  eye.mid = mix3(eye.inner, eye.outer, 0.5);
  return { A, F, S, nose, lip, eye };
}

const smax = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
};
function noseModel(ctx, N, O, skin) {
  const { F, S, A } = N,
    mm = F.mm;
  let X = norm(F.dirSkull(N.nose.fwd || F.F)),
    Y = F.dirSkull(N.nose.up || F.U);
  X = norm([X[0], X[1], 0]);
  Y = norm(perp([Y[0], Y[1], 0], X));
  if (O.noseTilt) {
    const a = -O.noseTilt * D2R,
      c = Math.cos(a),
      s = Math.sin(a),
      r = (d) => [d[0] * c - d[1] * s, d[0] * s + d[1] * c, 0];
    X = r(X);
    Y = r(Y);
  }
  const c0 = S(N.nose.c),
    t0 = S(N.nose.tip || mad(N.nose.c, N.nose.fwd || F.F, 0.008));
  const sh = O.noseShift || [0, 0];
  let C = [c0[0] + sh[0], c0[1] + sh[1], 0];
  const hw = ((N.nose.width || 0.024) / mm / 2) * O.noseSize * O.noseW,
    hh = ((N.nose.height || 0.017) / mm / 2) * O.noseSize * O.noseH;
  let xf = cl(dot(sub(t0, c0), X), 4, 16);
  const k = hw / 12;
  let bridge = null;
  if (A.skin && O.fit > 0) {
    const sk = A.skin,
      go = (u, v, du, dv, n) => {
        for (let s = 0; s < n; s++) {
          const d = sk(u, v, 0);
          if (d < 0.03) return [u, v];
          const st = Math.max(0.2, d * 0.8);
          u += du * st;
          v += dv * st;
        }
        return null;
      };
    const fr = [];
    let best = null;
    for (let v = c0[1] - 2.2 * hh; v <= c0[1] + 1.2 * hh; v += 1) {
      const q = go(t0[0] + 20, v, -1, 0, 80);
      if (q && q[0] > c0[0] - 25) {
        fr.push(q);
        if (!best || q[0] > best[0]) best = q;
      }
    }
    if (best) {
      const near = fr.filter((q) => q[0] > best[0] - 1.0),
        vm = near.reduce((a, q) => a + q[1], 0) / near.length;
      const b1 = go(best[0] - 30 * k, best[1] + 50, 0, -1, 100),
        b2 = go(best[0] - 12 * k, best[1] + 50, 0, -1, 100);
      if (b1 && b2) {
        const sl = cl((b2[1] - b1[1]) / (b2[0] - b1[0]), -0.8, 0.1);
        bridge = { u: b2[0], v: b2[1], sl };
        const tipU = Math.min(t0[0], best[0] + O.protrude * k);
        const rearU = tipU - 10 * k,
          topV = b2[1] + sl * (rearU - b2[0]);
        const cv = mix(vm, topV - hh, 0.6);
        const tipV = cv + O.sit * hh;
        const Cn = [tipU - X[0] * xf - Y[0] * O.sit * hh, tipV - X[1] * xf - Y[1] * O.sit * hh];
        C = [mix(c0[0], Cn[0], cl(O.fit)) + sh[0], mix(c0[1], Cn[1], cl(O.fit)) + sh[1], 0];
      }
    }
  }
  const toS = (p) => [C[0] + X[0] * p[0] + Y[0] * p[1], C[1] + X[1] * p[0] + Y[1] * p[1], p[2]];
  const toL = (q) => {
    const a = q[0] - C[0],
      b = q[1] - C[1];
    return [a * X[0] + b * X[1], a * Y[0] + b * Y[1], q[2]];
  };
  const dS = (d) => [X[0] * d[0] + Y[0] * d[1], X[1] * d[0] + Y[1] * d[1], d[2]];
  let skinD;
  if (A.skin) skinD = (p) => A.skin(...toS(p));
  else
    skinD = (p) => {
      const q = toS(p),
        h = skin.near(q);
      return dot(sub(q, h.p), h.n);
    };
  const e = O.square,
    ef = O.flat,
    y0 = 0.15 * hh,
    back = 16 * k;
  const over = (p) => {
    const q = toS(p),
      zn = Math.abs(p[2]) / hw;
    return (q[1] - (bridge.v + bridge.sl * (q[0] - bridge.u) + 0.5 * k - 3.2 * k * zn * zn)) / Math.hypot(1, bridge.sl);
  };
  const padD = (p) => {
    let x = p[0],
      y = p[1],
      z = Math.abs(p[2]);
    const yn = y / hh;
    x += O.overhang * k * Math.pow(cl((O.sit - yn) / 1.3), 1.3);
    const wz = hw * (1 - O.taper * Math.pow(cl((0.4 - yn) / 1.4), 1.15));
    const hy = hh * (y > 0 ? (bridge ? 1.5 : 1) : 1 + 0.12 * O.philtrum * gs(z, 0, 0.3 * hw));
    const ee = y > 0 ? e : mix(e, 2.0, 0.7);
    const q2 = Math.pow(Math.pow(z / wz, ee) + Math.pow(Math.abs(y) / hy, ee), 1 / ee);
    const xc = xf - 8 * k,
      qx = x > xc ? (x - xc) / (8 * k) : (xc - x) / back;
    const q = Math.pow(Math.pow(q2, ef) + Math.pow(qx, ef), 1 / ef);
    let d = (q - 1) * Math.min(hw, hh) * 0.95;
    d -= 0.6 * k * O.dome * gs(z, 0.4 * hw, 0.32 * hw) * gs(yn, 0.45, 0.5);
    if (bridge) d = smax(d, over(p), 2.2 * k);
    return d;
  };
  const edgeD = (p) => {
    const yn = p[1] / hh,
      zn = Math.abs(p[2]) / hw;
    const side = ss(0.3, 0.9, zn) * (1 - ss(0.5, 1.1, yn));
    const xr = -k * mix(O.reachTop, O.reach, side) + 2.5 * k * ss(-0.2, -1.1, yn) * (1 - side * 0.5);
    const wz = 1 - O.taper * Math.pow(cl((0.4 - yn) / 1.4), 1.15);
    const low = (yn + 1.0 + 0.2 * O.philtrum * gs(zn, 0, 0.2)) * hh;
    const wide = (wz - zn) * hw + 0.5 * k + 3 * k * ss(-0.3, 0.3, yn);
    return Math.min(p[0] - xr, low + 0.5 * k, wide);
  };
  const core = [-10 * k, 0.5 * k, 0];
  const NA = 40,
    NB = 64,
    AMAX = 1.75;
  const dirOf = (a, b) => [Math.cos(a), Math.sin(a) * Math.sin(b), Math.sin(a) * Math.cos(b)];
  const RS = new Float32Array((NA + 1) * (NB / 2 + 1)),
    RP = new Float32Array(RS.length),
    RE = new Float32Array(RS.length);
  const id = (i, j) => i * (NB / 2 + 1) + j;
  const march = (fn, d, r0, r1) => {
    let r = r1;
    for (let s = 0; s < 40; s++) {
      const v = fn(mad(core, d, r));
      if (Math.abs(v) < 0.02) break;
      r -= cl(v, -4, 4) * 0.9;
      if (r < r0) return r0;
      if (r > r1 + 10) return r1 + 10;
    }
    return r;
  };
  for (let j = 0; j <= NB / 2; j++)
    for (let i = 0; i <= NA; i++) {
      const a = (i / NA) * AMAX,
        b = -Math.PI / 2 + (j / NB) * 2 * Math.PI,
        d = dirOf(a, b);
      const rs = march(skinD, d, 2, 40 * k),
        rp = march(padD, d, 0, 40 * k);
      RS[id(i, j)] = rs;
      RP[id(i, j)] = rp;
    }
  const R = new Float32Array(RS.length);
  for (let j = 0; j <= NB / 2; j++)
    for (let i = 0; i <= NA; i++) {
      const a = (i / NA) * AMAX,
        b = -Math.PI / 2 + (j / NB) * 2 * Math.PI,
        d = dirOf(a, b),
        o = id(i, j);
      const rs = RS[o],
        rp = RP[o];
      const ps = mad(core, d, rs),
        ed = edgeD(mad(core, d, Math.max(rs, Math.min(rp, rs + 3 * k))));
      const margin = O.proud * k * (0.4 + 0.6 * ss(0, 6 * k, ed)) * mix(1, 0.3, ss(0.3, 1, ps[1] / hh));
      let r = smax(Math.min(rp, rs + mix(3.6, 2.2, ss(0.2, 1, ps[1] / hh)) * k), rs + margin, 2.0 * k);
      r = mix(rs - 0.8 * k, r, ss(-1.5 * k, 2.5 * k, ed));
      R[o] = r;
      RE[o] = ed;
    }
  for (let it = 0; it < 3; it++) {
    const Q = R.slice();
    for (let j = 0; j <= NB / 2; j++)
      for (let i = 1; i < NA; i++) {
        const o = id(i, j),
          jm = j > 0 ? o - 1 : o + 1,
          jp = j < NB / 2 ? o + 1 : o - 1;
        R[o] = 0.5 * Q[o] + 0.125 * (Q[o - NB / 2 - 1] + Q[o + NB / 2 + 1] + Q[jm] + Q[jp]);
      }
  }
  {
    let mx = -1e9;
    for (let j = 0; j <= NB / 2; j++)
      for (let i = 0; i <= NA; i++) mx = Math.max(mx, core[0] + Math.cos((i / NA) * AMAX) * R[id(i, j)]);
    const fx = xf - mx;
    for (let i = 0; i <= NA; i++) {
      const w = ss(1.2, 0.2, (i / NA) * AMAX);
      for (let j = 0; j <= NB / 2; j++) R[id(i, j)] += fx * w;
    }
  }
  const look = (T, a, b) => {
    let bb = Math.atan2(Math.sin(b), Math.abs(Math.cos(b)));
    const fi = cl((a / AMAX) * NA, 0, NA - 1e-4),
      fj = cl(((bb + Math.PI / 2) / (2 * Math.PI)) * NB, 0, NB / 2 - 1e-4),
      i = fi | 0,
      j = fj | 0,
      u = fi - i,
      v = fj - j,
      o = id(i, j),
      n = NB / 2 + 1;
    return (T[o] * (1 - v) + T[o + 1] * v) * (1 - u) + (T[o + n] * (1 - v) + T[o + n + 1] * v) * u;
  };
  const aEnd = new Float32Array(NB / 2 + 1);
  for (let j = 0; j <= NB / 2; j++) {
    let i = 4;
    while (i < NA && RE[id(i, j)] > -0.5 * k) i++;
    aEnd[j] = (i / NA) * AMAX;
  }
  for (let it = 0; it < 6; it++) {
    const Q = aEnd.slice();
    for (let j = 0; j <= NB / 2; j++)
      aEnd[j] = 0.5 * Q[j] + 0.25 * (Q[Math.max(0, j - 1)] + Q[Math.min(NB / 2, j + 1)]);
  }
  const endAt = (b) => {
    const bb = Math.atan2(Math.sin(b), Math.abs(Math.cos(b))),
      fj = cl(((bb + Math.PI / 2) / (2 * Math.PI)) * NB, 0, NB / 2 - 1e-4),
      j = fj | 0;
    return mix(aEnd[j], aEnd[j + 1], fj - j);
  };
  const surf = (s, th) => {
    const ae = endAt(th);
    if (s <= 1) {
      const a = s * ae;
      return mad(core, dirOf(a, th), look(R, a, th));
    }
    const t = (s - 1) / 0.2,
      a = Math.min(AMAX, ae + 0.12 * t);
    return mad(core, dirOf(a, th), Math.min(look(R, a, th), look(RS, a, th)) - 2.5 * k * t);
  };
  const inside = (q) => {
    const p = toL(q),
      d = sub(p, core),
      l = len(d) || 1,
      a = Math.acos(cl(d[0] / l, -1, 1)),
      b = Math.atan2(d[1], d[2]);
    const ae = endAt(b),
      r = look(R, Math.min(a, AMAX), b);
    return { d: r - l, past: (a - ae) * r, dir: dS(mul(d, 1 / l)) };
  };
  const xb = xf - 4 * k;
  const unwrap = (p) => {
    const az = Math.abs(p[2]);
    return [az + 0.7 * Math.max(0, xb - p[0]) * ss(0.45 * hw, 0.85 * hw, az), p[1]];
  };
  const nc = [O.nostrilAt[0] * hw, O.nostrilAt[1] * hh],
    nr = 2.1 * k * Math.max(0.01, O.nostril);
  const tail = [];
  {
    const L = O.slit * k,
      P0 = nc,
      P1 = [nc[0] + 1.4 * L, nc[1] - 2.0 * L],
      P2 = [nc[0] + 3.6 * L, nc[1] - 3.0 * L],
      P3 = [nc[0] + 6.4 * L, nc[1] - 3.4 * L];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12,
        a = (1 - t) ** 3,
        b = 3 * t * (1 - t) ** 2,
        c = 3 * t * t * (1 - t),
        d = t ** 3;
      tail.push([
        a * P0[0] + b * P1[0] + c * P2[0] + d * P3[0],
        a * P0[1] + b * P1[1] + c * P2[1] + d * P3[1],
        mix(nr * 0.75, 0.4 * k * O.nostril, Math.pow(t, 0.55)),
        t,
      ]);
    }
  }
  const nostril = (a, y) => {
    const dx = a - nc[0],
      dy = y - nc[1],
      ca = Math.cos(0.35),
      sa = Math.sin(0.35);
    let d = Math.hypot((dx * ca - dy * sa) / 0.95, (dx * sa + dy * ca) / 1.15) - nr,
      t = 0,
      up = dy;
    for (let i = 0; i < 12; i++) {
      const A = tail[i],
        B = tail[i + 1],
        vx = B[0] - A[0],
        vy = B[1] - A[1],
        w = cl(((a - A[0]) * vx + (y - A[1]) * vy) / (vx * vx + vy * vy || 1));
      const qx = a - A[0] - vx * w,
        qy = y - A[1] - vy * w,
        dd = Math.hypot(qx, qy) - mix(A[2], B[2], w);
      if (dd < d) {
        d = dd;
        t = mix(A[3], B[3], w);
        up = qy;
      }
    }
    return [d, t, up];
  };
  const grooveAt = (z, y) => {
    const yn = y / hh;
    return gs(z, 0, 0.9 * k + 0.5 * k * ss(0, -1, yn)) * ss(0.7, 0.0, yn) * (0.55 + 0.45 * ss(0.2, -0.8, yn));
  };
  const feat = (p, s) => {
    const [a, y] = unwrap(p),
      [d, t, up] = nostril(a, y);
    const fade = (1 - ss(0.82, 0.98, s)) * (O.nostril > 0 ? 1 : 0);
    const hole = ss(0.6 * k, -0.8 * k, d) * fade;
    const deep = O.nostrilDeep * k * mix(1, 0.35, ss(0.05, 0.7, t));
    const wing = O.wing * gs(d, 1.6 * k, 1.5 * k) * ss(0, 2 * k, up + 0.5 * (a - nc[0])) * (1 - ss(0.7, 1, t)) * fade;
    const g = O.groove * grooveAt(p[2], p[1]) * (1 - ss(0.9, 1.05, s));
    return { off: -deep * hole + 0.6 * k * wing - 0.8 * k * g, hole, wing, g, d, t };
  };
  return { C, X, Y, hw, hh, xf, xb, k, core, toS, toL, dS, surf, inside, feat, unwrap, nostril, nc, nr, tail, y0 };
}

function buildNose(ctx, N, M, O, skin) {
  const { F } = N;
  const r = ctx.range(3)[0];
  if (!r) return null;
  const T = trisOf(ctx.m, r),
    G = gridFor(r.i1 - r.i0, T.length, 56);
  if (!G) return null;
  const m = ctx.m,
    { R, C } = G;
  const ths = [];
  {
    const n = 720,
      acc = [0];
    for (let i = 0; i < n; i++) {
      const th = ((i + 0.5) / n) * 2 * Math.PI,
        cy = Math.sin(th),
        cz = Math.abs(Math.cos(th));
      acc.push(acc[i] + 1 + 0.8 * gs(cy, -0.3, 0.4) * ss(0.2, 0.7, cz) + 0.6 * gs(cz, 0, 0.2) * (cy < 0 ? 1 : 0));
    }
    let j = 0;
    for (let i = 0; i < C; i++) {
      const d = (acc[n] * i) / C;
      while (acc[j + 1] < d) j++;
      ths.push(((j + (d - acc[j]) / (acc[j + 1] - acc[j])) / n) * 2 * Math.PI);
    }
  }
  const nIn = 2,
    sOf = (i) => (i < R - nIn ? 0.01 + 0.99 * (i / (R - nIn - 1)) : 1 + (0.2 * (i - (R - nIn - 1))) / nIn);
  for (let i = 0; i < R; i++)
    for (let j = 0; j < C; j++) {
      const s = sOf(i),
        th = ths[j],
        p = M.surf(s, th),
        v = r.i0 + i * C + j;
      const e = 0.015,
        a = sub(M.surf(s + e, th), M.surf(Math.max(0, s - e), th)),
        b = sub(M.surf(s, th + e), M.surf(s, th - e));
      let n = norm(cross(a, b));
      if (dot(n, sub(p, M.core)) < 0) n = mul(n, -1);
      const f = M.feat(p, s);
      const dir = norm(mix3(n, [1, 0.1, 0.35 * Math.sign(p[2])], 0.5 * ss(1.5 * M.k, 0, f.d) * (1 - 0.6 * f.t)));
      m.pos.set(F.toRest(M.toS(mad(p, dir, f.off))), 3 * v);
      const edge = ss(0.85, 1.0, s);
      m.color.set(mul(O.leather, mix(1, 0.4, f.hole) * mix(1, 0.8, cl(f.g))), 3 * v);
      const ao = cl(mix(1, 0.15, f.hole) * mix(1, 0.75, cl(f.g)) * mix(1, 0.75, edge), 0.05, 1);
      const wet = cl(
        O.wet *
          (0.75 + 0.5 * gs(p[1] / M.hh, 0.4, 0.5) + 0.5 * gs(f.d, 1.2 * M.k, 1.5 * M.k)) *
          (1 - 0.8 * f.hole) *
          (1 - 0.6 * edge),
      );
      m.mat[4 * v] = 1;
      m.mat[4 * v + 1] = ao;
      m.mat[4 * v + 2] = 0.002;
      m.mat[4 * v + 3] = wet;
      bindHead(ctx, v);
    }
  for (let v = r.i0 + R * C; v < r.i1; v++) {
    m.pos.set(g3(m.pos, r.i0), 3 * v);
    m.mat.set([1, 1, 0.002, 0.3], 4 * v);
    m.color.set(O.leather, 3 * v);
    bindHead(ctx, v);
  }
  layGrid(m, r, T, R, C, true, false);
  let Nn = gridNormals(m, r, T);
  const probe = (R >> 2) * C;
  if (dot(g3(Nn, probe), F.dirRest(M.X)) < 0) {
    layGrid(m, r, T, R, C, true, true);
    Nn = gridNormals(m, r, T);
  }
  for (let v = r.i0; v < r.i1; v++) {
    let n = g3(Nn, v - r.i0);
    n = len(n) > 0 ? norm(n) : F.dirRest(M.X);
    m.nrm.set(n, 3 * v);
    if (m.comb) m.comb.set(mul(F.dirRest(M.X), -1), 3 * v);
  }
  const moved = new Set();
  if (O.seat > 0)
    for (const v of skin.verts) {
      const q = skin.sk(v);
      if (dist(q, M.C) > 2.4 * M.hw) continue;
      const I = M.inside(q);
      if (I.past > -1) continue;
      const need = (0.8 + (O.nostrilDeep + 1.5) * ss(2, 6 * M.k, -I.past)) * M.k - I.d;
      if (need <= 0) continue;
      m.pos.set(F.toRest(mad(q, I.dir, -Math.min(need, 8) * O.seat)), 3 * v);
      moved.add(v);
    }
  renormSet(ctx, moved);
  return { R, C, moved: moved.size };
}

function spline(P, n) {
  const out = [],
    L = P.length;
  for (let i = 0; i < n; i++) {
    const f = (i / (n - 1)) * (L - 1),
      j = Math.min(L - 2, f | 0),
      t = f - j;
    const a = P[Math.max(0, j - 1)],
      b = P[j],
      c = P[j + 1],
      d = P[Math.min(L - 1, j + 2)];
    out.push(
      [0, 1, 2].map(
        (k) =>
          0.5 *
          (2 * b[k] +
            (c[k] - a[k]) * t +
            (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t +
            (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t),
      ),
    );
  }
  return out;
}
function resample(P, n) {
  const acc = [0];
  for (let i = 1; i < P.length; i++) acc.push(acc[i - 1] + dist(P[i], P[i - 1]));
  const tot = acc[acc.length - 1],
    out = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const d = (tot * i) / (n - 1);
    while (j < P.length - 2 && acc[j + 1] < d) j++;
    out.push(mix3(P[j], P[j + 1], cl((d - acc[j]) / Math.max(1e-9, acc[j + 1] - acc[j]))));
  }
  return { pts: out, tot };
}

function lipModel(ctx, N, O, skin, muzL) {
  const NL = 48;
  let src = N.lip.map((p) => [p[0], p[1] + O.lipShift, p[2]]);
  let dense = spline(src, 200);
  if (O.lipLen < 1) dense = dense.slice(0, Math.max(8, Math.round(200 * O.lipLen)));
  else if (O.lipLen > 1) {
    const a = dense[180],
      b = dense[199],
      d = norm(sub(b, a)),
      ext = (O.lipLen - 1) * resample(dense, 2).tot;
    for (let i = 1; i <= 10; i++) dense.push(mad(b, d, (ext * i) / 10));
  }
  let { pts } = resample(dense, NL);
  const snap = () => {
    pts = pts.map((p, i) => {
      const q = skin.near(p).p;
      return i === 0 && src[0][2] < 2 ? [q[0], q[1], 0] : q;
    });
  };
  const relax = (it) => {
    for (let k = 0; k < it; k++)
      pts = pts.map((p, i) => (i === 0 || i === NL - 1 ? p : mix3(p, mix3(pts[i - 1], pts[i + 1], 0.5), 0.5)));
  };
  snap();
  relax(6);
  snap();
  relax(4);
  snap();
  pts = resample(pts, NL).pts;
  const L = { pts, NL };
  const frame = () => {
    L.nrm = pts.map((p) => skin.near(p).n);
    for (let k = 0; k < 6; k++)
      L.nrm = L.nrm.map((n, i) => norm(add(add(n, n), add(L.nrm[Math.max(0, i - 1)], L.nrm[Math.min(NL - 1, i + 1)]))));
    if (pts[0][2] === 0) L.nrm[0] = norm([L.nrm[0][0], L.nrm[0][1], 0]);
    L.tan = pts.map((p, i) => norm(sub(pts[Math.min(NL - 1, i + 1)], pts[Math.max(0, i - 1)])));
    L.up = pts.map((p, i) => {
      let u = norm(cross(L.tan[i], L.nrm[i]));
      if (u[1] < 0) u = mul(u, -1);
      return u;
    });
    L.acc = [0];
    for (let i = 1; i < NL; i++) L.acc.push(L.acc[i - 1] + dist(pts[i], pts[i - 1]));
    L.tot = L.acc[NL - 1];
    L.pts = pts;
    L.u0 = pts[NL - 1][0];
    L.u1 = pts[0][0];
    const byU = pts
      .map((p, i) => [p[0], i])
      .sort((a, b) => a[0] - b[0])
      .filter((e, i, a) => !i || e[0] - a[i - 1][0] > 0.05);
    L.vAt = curve(byU.map(([u, i]) => [u, pts[i][1]]));
    L.wAt = curve(byU.map(([u, i]) => [u, pts[i][2]]));
    L.lo = [1e9, 1e9];
    L.hi = [-1e9, -1e9];
    for (const p of pts)
      for (let k = 0; k < 2; k++) {
        L.lo[k] = Math.min(L.lo[k], p[k]);
        L.hi[k] = Math.max(L.hi[k], p[k]);
      }
  };
  frame();
  L.resnap = () => {
    snap();
    relax(2);
    frame();
  };
  const Q = { d: 1e9, h: 0, a: 0, o: 0, i: 0, over: 0 };
  L.at = (u, v, w) => {
    const aw = Math.abs(w);
    let bd = 1e18,
      bi = 0,
      bt = 0;
    for (let i = 0; i < NL - 1; i++) {
      const A = L.pts[i],
        B = L.pts[i + 1],
        x = B[0] - A[0],
        y = B[1] - A[1],
        z = B[2] - A[2];
      const t = cl(((u - A[0]) * x + (v - A[1]) * y + (aw - A[2]) * z) / (x * x + y * y + z * z || 1));
      const dx = u - A[0] - x * t,
        dy = v - A[1] - y * t,
        dz = aw - A[2] - z * t,
        d = dx * dx + dy * dy + dz * dz;
      if (d < bd) {
        bd = d;
        bi = i;
        bt = t;
      }
    }
    const A = L.pts[bi],
      B = L.pts[bi + 1],
      c = mix3(A, B, bt),
      d = [u - c[0], v - c[1], aw - c[2]];
    const up = L.up[bi],
      n = L.nrm[bi];
    Q.d = Math.sqrt(bd);
    Q.h = dot(d, up);
    Q.o = dot(d, n);
    Q.a = mix(L.acc[bi], L.acc[bi + 1], bt) / L.tot;
    Q.i = bi;
    Q.over = bi === NL - 2 && bt >= 1 ? Math.max(0, dot(d, L.tan[NL - 1])) : 0;
    return Q;
  };
  L.show = (a) => mix(O.lipFront, 1, ss(0.02, 0.22, a)) * (1 - ss(O.lipEnd, 1.0, a)) * (0.9 + 0.1 * gs(a, 0.55, 0.3));
  L.half = (a) =>
    0.5 * O.lipThick * mix(0.7, 1, ss(0.05, 0.3, a)) * mix(1, 1.15, gs(a, 0.6, 0.2)) * mix(1, 0.6, ss(0.75, 1, a));
  L.band = (h, a) => {
    const w = L.half(a),
      s = O.lipSoft;
    return h > 0 ? 1 - ss(w * (1 - 0.6 * s), w * (1 + 0.5 * s), h) : 1 - ss(w * (1 - 0.5 * s), w * (1 + 0.9 * s), -h);
  };
  L.brk = (a, side) => 1 - O.lipBreak * 0.45 * ss(-0.1, 0.5, noise((a * L.tot) / 5, side * 3.7, 1.3));
  L.dark = (u, v, w) => {
    if (u < L.lo[0] - 12 || v < L.lo[1] - 12 || v > L.hi[1] + 12) return 0;
    const q = L.at(u, v, w);
    if (q.d > 14) return 0;
    const reach = 1 - ss(6, 12, Math.abs(q.o));
    return cl(L.band(q.h, q.a) * L.show(q.a) * L.brk(q.a, w < 0 ? -1 : 1) * reach * (1 - ss(0, 3, q.over)));
  };
  return L;
}

function buildLips(ctx, N, L, O, skin) {
  const { m } = ctx,
    { F } = N;
  const moved = new Set();
  if (O.lipOver > 0) {
    for (const v of skin.verts) {
      const q = skin.sk(v);
      if (q[0] < L.lo[0] - 8 || q[1] < L.lo[1] - 12 || q[1] > L.hi[1] + 12) continue;
      const a = L.at(q[0], q[1], q[2]);
      if (a.d > 12) continue;
      const k = O.lipOver * ss(0.02, 0.25, a.a) * (1 - ss(0.8, 1.0, a.a)) * (1 - ss(0, 6, a.over));
      const off = k * (0.9 * gs(a.h, 3.2, 3.0) - 1.1 * gs(a.h, -2.2, 2.6));
      if (Math.abs(off) < 0.02) continue;
      const n = L.nrm[a.i],
        sg = q[2] < 0 ? -1 : 1;
      m.pos.set(F.toRest(mad(q, [n[0], n[1], n[2] * sg], off)), 3 * v);
      moved.add(v);
    }
    renormSet(ctx, moved);
    skin.refresh();
  }
  for (const side of [1, -1]) {
    const r = ctx.range(4, side)[0];
    if (!r) continue;
    const T = trisOf(m, r),
      nv = r.i1 - r.i0,
      C = 3,
      R = Math.min((nv / C) | 0, ((T.length / 4) | 0) + 1);
    if (R < 4) continue;
    for (let i = 0; i < R; i++) {
      const a = i / (R - 1),
        f = a * (L.NL - 1),
        j = Math.min(L.NL - 2, f | 0),
        t = f - j;
      const p = mix3(L.pts[j], L.pts[j + 1], t),
        n = norm(mix3(L.nrm[j], L.nrm[j + 1], t)),
        up = norm(mix3(L.up[j], L.up[j + 1], t));
      const sh = L.show(a) * L.brk(a, side),
        w = L.half(a) * O.lipStrip * mix(0.35, 1, sh);
      const proud = mix(-0.8, 0.15, ss(0.3, 0.9, sh));
      const rows = [
        [-w * 1.1, -0.9],
        [-w * 0.15, proud],
        [w * 0.9, -0.5],
      ];
      rows.forEach(([h, o], c) => {
        const v = r.i0 + i * C + c,
          q = mad(mad(p, up, h), n, o);
        m.pos.set(F.toRest([q[0], q[1], q[2] * side]), 3 * v);
        m.color.set(mul(O.lipCol, mix(2.2, 1, ss(0.2, 0.8, sh)) * (c === 1 ? 0.8 : 1.2)), 3 * v);
        m.mat.set([2, c === 1 ? 0.6 : 0.8, 0.002, 0.15], 4 * v);
        const nn = F.dirRest(
          norm(mad([n[0], n[1], n[2] * side], [up[0], up[1], up[2] * side], c === 0 ? -0.6 : c === 2 ? 0.2 : -0.2)),
        );
        m.nrm.set(nn, 3 * v);
        if (m.comb) m.comb.set(nn, 3 * v);
        bindHead(ctx, v);
      });
    }
    for (let v = r.i0 + R * C; v < r.i1; v++) {
      m.pos.set(g3(m.pos, r.i0), 3 * v);
      m.nrm.set(g3(m.nrm, r.i0), 3 * v);
      bindHead(ctx, v);
    }
    const keepN = m.nrm.slice(3 * r.i0, 3 * r.i1);
    layGrid(m, r, T, R, C, false, false);
    const G = gridNormals(m, r, T),
      mid = (R >> 1) * 3 + 1;
    if (dot(g3(G, mid), g3(keepN, mid)) < 0) layGrid(m, r, T, R, C, false, true);
  }
  return moved.size;
}

function buildWhiskers(ctx, N, L, O, skin, muzL) {
  const { F, A, eye } = N,
    rnd = rng(O.seed * 7919 + 13),
    gau = () => (rnd() + rnd() + rnd() - 1.5) * 1.4;
  const K = 8,
    list = [];
  const coatD = (q) => (A.coat && A.skin ? cl(A.skin(...q) - A.coat(...q), 0, 12) : 2);
  const grow = (root, d0, bend, length, o = {}) => {
    const pts = [root.p];
    let d = norm(d0),
      p = root.p;
    const st = length / (K - 1) / 3;
    for (let i = 1; i < K; i++) {
      for (let s = 0; s < 3; s++) {
        const t = ((i - 1) * 3 + s + 0.5) / ((K - 1) * 3);
        d = norm(mad(d, bend, ((0.4 + 1.2 * t) / ((K - 1) * 3)) * O.wCurve));
        p = mad(p, d, st);
      }
      pts.push(p);
    }
    list.push({ pts, root, w: o.w ?? 1, col: o.col || O.wCol, tip: o.tip || null, gloss: o.gloss ?? 1, op: o.op ?? 1 });
  };
  const onSide = (u, v, side) => {
    const w = A.surf ? A.surf(u, v) : 16;
    return skin.near([u, v, side * Math.max(w, 2)]);
  };
  const u0 = eye.mid[0];
  const nW = Math.max(0, Math.round(O.whiskers)),
    rows = cl(Math.round(O.rows), 1, 7);
  const per = Array.from({ length: rows }, (_, i) => 0.6 + Math.sin((Math.PI * (i + 0.5)) / rows));
  const ps = per.reduce((a, b) => a + b, 0);
  const cnt = per.map((x) => Math.floor((nW * x) / ps));
  let left = nW - cnt.reduce((a, b) => a + b, 0);
  per
    .map((x, i) => [(nW * x) / ps - cnt[i], i])
    .sort((a, b) => b[0] - a[0])
    .forEach(([, i]) => {
      if (left-- > 0) cnt[i]++;
    });
  for (const side of [1, -1]) {
    for (let r = 0; r < rows; r++) {
      const ry = rows > 1 ? r / (rows - 1) : 0.5;
      for (let c = 0; c < cnt[r]; c++) {
        const cx = (c + 0.5 + (r % 2 ? 0.25 : -0.25) * 0.6 + 0.15 * gau()) / cnt[r];
        const span = mix(0.8, 1, Math.sin(Math.PI * (0.15 + 0.7 * ry)));
        const along = mix(O.wAt[0], O.wAt[1], 0.5 + (cl(cx, 0.02, 0.98) - 0.5) * span);
        const u = Math.min(u0 + along * muzL, L.u1 - 8),
          v = L.vAt(u) + mix(O.wHigh[1], O.wHigh[0], ry) + 0.8 * gau() - 2 * (cx - 0.5);
        const root = onSide(u, v, side);
        const length =
          O.wLen *
          muzL *
          mix(1, 0.5, cx ** 1.2) *
          mix(0.82, 1, Math.sin(Math.PI * (0.2 + 0.65 * ry))) *
          (0.9 + 0.18 * rnd());
        const el = (mix(24, -30, ry) * O.wSpread + 6 * gau()) * D2R,
          az = (mix(28, -8, cx) * O.wSweep + 7 * gau()) * D2R;
        const d0 = [-Math.sin(az) * Math.cos(el), Math.sin(el), side * Math.cos(az) * Math.cos(el)];
        const bend = [
          -0.75 * O.wSweep * (0.8 + 0.4 * rnd()),
          -0.95 * O.wDroop * (0.8 + 0.4 * rnd()) * mix(1.1, 0.8, ry),
          -side * 0.1,
        ];
        const pale = rnd() < O.wPale * mix(0.3, 1.8, ry);
        grow(root, d0, bend, length, {
          w: mix(1.1, 0.75, cx) * (0.9 + 0.2 * rnd()),
          col: pale ? [0.16, 0.13, 0.1] : mul(O.wCol, 0.8 + 0.5 * rnd()),
          tip: pale ? [0.4, 0.35, 0.3] : [0.07, 0.06, 0.055],
          gloss: 0.8 + 0.4 * rnd(),
        });
      }
    }
    for (let i = 0; i < O.brow; i++) {
      const t = O.brow > 1 ? i / (O.brow - 1) : 0.5,
        b = mix3(eye.inner, eye.outer, 0.15 + 0.4 * t);
      const root = skin.near([b[0] - 1, b[1] + eye.r * 0.95 + 2 + (i % 2), side * (b[2] + 1)]);
      const d0 = [0.35 - 0.3 * t + 0.1 * gau(), 0.75, side * 0.6];
      grow(root, d0, [-1.3, -0.5, side * 0.3], (0.36 + 0.1 * rnd()) * muzL * mix(1, 0.8, t) + coatD(root.p) * 0.5, {
        w: 0.8,
        tip: [0.07, 0.06, 0.055],
      });
    }
    for (let i = 0; i < O.cheek; i++) {
      const u = L.u0 - 12 - 5 * i + 2 * gau(),
        v = L.vAt(L.u0) + 12 - 6 * i;
      const root = onSide(u, v, side);
      grow(root, [-0.3, 0.05 - 0.2 * i, side], [-1.0, -0.6, 0], 0.42 * muzL * (0.85 + 0.3 * rnd()) + coatD(root.p), {
        w: 0.75,
        col: i % 2 ? [0.3, 0.26, 0.22] : O.wCol,
        tip: i % 2 ? [0.5, 0.45, 0.4] : null,
        op: 0.85,
      });
    }
  }
  for (let i = 0; i < O.chin; i++) {
    const u = u0 + mix(0.5, 0.72, (i + rnd()) / O.chin) * muzL,
      w = (i % 2 ? 1 : -1) * (1.5 + 5 * rnd());
    const root = skin.near([u, L.vAt(u) - 14, w]);
    grow(root, [-0.25 + 0.15 * gau(), -1, w * 0.06 + 0.1 * gau()], [-0.9, 0, 0], (0.26 + 0.12 * rnd()) * muzL, {
      w: 0.7,
      col: [0.32, 0.29, 0.26],
      tip: [0.5, 0.46, 0.42],
      op: 0.8,
    });
  }
  const n = list.length,
    W0 = ctx.spec.whiskers || {};
  const W = {
    ...W0,
    count: n,
    k: K,
    taper: O.wTaper,
    pos: new Float32Array(3 * K * n),
    color: new Float32Array(3 * K * n),
    ao: new Float32Array(K * n),
    nrm: new Float32Array(3 * n),
    tri: new Uint32Array(n),
    bary: new Float32Array(2 * n),
    width: new Float32Array(n),
    opacity: new Float32Array(n),
    gloss: new Float32Array(n),
  };
  list.forEach((s, i) => {
    for (let k = 0; k < K; k++) {
      const t = k / (K - 1);
      W.pos.set(F.toRest(s.pts[k]), 3 * (K * i + k));
      W.color.set(s.tip ? mix3(s.col, s.tip, ss(0.4, 1, t)) : s.col, 3 * (K * i + k));
      W.ao[K * i + k] = mix(0.7, 1, ss(0, 0.3, t));
    }
    W.nrm.set(norm(F.dirRest(s.root.n)), 3 * i);
    W.tri[i] = s.root.tri;
    W.bary[2 * i] = s.root.b[1];
    W.bary[2 * i + 1] = s.root.b[2];
    W.width[i] = (O.wWidth * s.w) / 1000;
    W.opacity[i] = s.op;
    W.gloss[i] = O.wGloss * s.gloss;
  });
  ctx.spec.whiskers = W;
  ctx.ownWhiskers = true;
  return n;
}

let KEEP = null;
export function build(ctx) {
  KEEP = null;
  const O = { ...DEF, ...(VARIANTS[ctx.P?.variant] || {}), ...(ctx.P?.muzzle || {}) };
  const N = anatomy(ctx),
    { F, S } = N,
    { spec } = ctx;
  const skin = skinOf(ctx, F, Math.min(N.eye.c[0] - 25, N.lip[N.lip.length - 1][0] - 30));
  const M = noseModel(ctx, N, O, skin);
  const tipS = M.toS([M.xf, 0, 0]);
  const muzL = Math.max(40, Math.hypot(tipS[0] - N.eye.mid[0], tipS[1] - N.eye.mid[1]));
  const info = {};
  const nb = buildNose(ctx, N, M, O, skin);
  if (nb) skin.refresh();
  const L = lipModel(ctx, N, O, skin, muzL);
  info.lipMoved = buildLips(ctx, N, L, O, skin);
  info.whiskers = buildWhiskers(ctx, N, L, O, skin, muzL);
  const r5 = (p) => p.map((v) => +v.toFixed(5));
  const cen = F.toRest(M.toS([M.xf - 7.4 * M.k, 0.5 * M.k, 0]));
  const size = 2 * M.hw * F.mm * 1.04;
  spec.nose = { ...(spec.nose || {}), center: cen, fwd: norm(F.dirRest(M.X)), up: norm(F.dirRest(M.Y)), size };
  spec.marks = { ...spec.marks, nose: cen.slice() };
  const mm = F.mm,
    toQ = (p, y, z) => S(typeof p === 'number' ? [p, y, z] : p);
  const shape = {
    dist(p, y, z) {
      const q = toQ(p, y, z);
      if (q[0] < L.lo[0] - 40 || q[1] < L.lo[1] - 40 || q[1] > L.hi[1] + 40) return 0.04;
      return Math.min(0.04, L.at(q[0], q[1], q[2]).d * mm);
    },
    dark(p, y, z) {
      const q = toQ(p, y, z);
      return L.dark(q[0], q[1], q[2]);
    },
    side(p, y, z) {
      const q = toQ(p, y, z);
      return L.at(q[0], q[1], q[2]).h * mm;
    },
    along(p, y, z) {
      const q = toQ(p, y, z);
      return L.at(q[0], q[1], q[2]).a;
    },
    thick: O.lipThick * mm,
    line: L.pts.filter((_, i) => i % 3 === 0 || i === L.NL - 1).map((p) => F.toRest(p)),
  };
  if (ctx.A) {
    ctx.A.lipShape = shape;
    if (M.inside)
      ctx.A.noseShape = {
        dist(p, y, z) {
          const q = toQ(p, y, z);
          if (dist(q, M.C) > 4 * M.hw) return 0.04;
          const I = M.inside(q);
          return Math.max(-I.d, I.past) * mm;
        },
      };
  }
  const NT = 16,
    R = L.pts.map((p) => F.toRest(p));
  const xa = R[R.length - 1][0],
    xb = Math.max(...R.map((p) => p[0]));
  const tab = [];
  for (let i = 0; i < NT; i++) {
    const x = mix(xa, xb, i / (NT - 1));
    let best = null;
    for (let j = 0; j < R.length - 1; j++) {
      const a = R[j],
        b = R[j + 1];
      if ((a[0] - x) * (b[0] - x) <= 0 && a[0] !== b[0]) {
        const t = (x - a[0]) / (b[0] - a[0]);
        best = [mix(a[1], b[1], t), mix(a[2], b[2], t), mix(L.acc[j], L.acc[j + 1], t) / L.tot];
        break;
      }
    }
    if (!best) {
      const j = i === 0 ? R.length - 1 : 0;
      best = [R[j][1], R[j][2], L.acc[j] / L.tot];
    }
    tab.push([best[0], best[1], L.show(best[2]), L.half(best[2]) * mm]);
  }
  const bot = F.toRest(M.toS(M.surf(0.9, -Math.PI / 2)));
  ctx.fx.muzzle = {
    lip: {
      x0: xa,
      x1: xb,
      tab: tab.map(r5),
      dark: O.lipDark,
      soft: O.lipSoft,
      brk: O.lipBreak,
      shade: O.lipShade,
      front: r5(R[0]),
      up: r5(F.U),
    },
    nose: {
      c: r5(F.toRest(M.C)),
      x: r5(norm(F.dirRest(M.X))),
      y: r5(norm(F.dirRest(M.Y))),
      mm,
      hw: M.hw,
      hh: M.hh,
      xf: M.xf,
      xb: M.xb,
      k: M.k,
      nc: M.nc,
      nr: M.nr,
      tail: M.tail.filter((_, i) => i % 3 === 0).map((t) => t.map((v) => +v.toFixed(3))),
      on: O.nostril > 0 ? 1 : 0,
      groove: O.groove,
      cell: O.cell * mm,
      relief: O.relief,
      patch: O.wetPatch,
      gain: O.noseGain,
      phil: O.philtrum,
      bot: r5(bot),
    },
  };
  const vis = (() => {
    let a0 = -1,
      a1 = -1;
    for (let i = 0; i <= 100; i++)
      if (L.show(i / 100) > 0.5) {
        if (a0 < 0) a0 = i;
        a1 = i;
      }
    if (a0 < 0) return 0;
    const p = L.pts[Math.round((a0 / 100) * (L.NL - 1))],
      q = L.pts[Math.round((a1 / 100) * (L.NL - 1))];
    return Math.hypot(p[0] - q[0], p[1] - q[1]) / muzL;
  })();
  const full = Math.hypot(L.pts[0][0] - L.pts[L.NL - 1][0], L.pts[0][1] - L.pts[L.NL - 1][1]) / muzL;
  ctx.fx.info.muzzle = {
    ...info,
    nose: nb,
    noseW: +(2 * M.hw * mm * 1000).toFixed(1),
    noseH: +(2 * M.hh * mm * 1000).toFixed(1),
    lip: +full.toFixed(2),
    lipVis: +vis.toFixed(2),
  };
  KEEP = ctx._muzzle = { O, N, M, L };
}

const F32 = new Float32Array(1),
  U32 = new Uint32Array(F32.buffer);
function h16(v) {
  F32[0] = v;
  const x = U32[0],
    s = (x >>> 16) & 0x8000,
    e = ((x >>> 23) & 255) - 112;
  if (e <= 0) return s;
  if (e >= 31) return s | 0x7bff;
  return s | ((e << 10) + (((x & 0x7fffff) + 0x1000) >> 13));
}
let H2F = null;
const half = () =>
  (H2F ||= Float32Array.from({ length: 65536 }, (_, h) => {
    const s = h & 0x8000 ? -1 : 1,
      e = (h >> 10) & 31,
      f = h & 1023;
    return e === 0 ? s * f * 2 ** -24 : e === 31 ? 0 : s * (1 + f / 1024) * 2 ** (e - 15);
  }));
const q8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const view = (T, A) => (A instanceof ArrayBuffer ? new T(A) : new T(A.buffer, A.byteOffset, A.byteLength >> 2));

function dress(G, io) {
  const { O, N, M, L } = G,
    F = N.F,
    mm = F.mm;
  const lo = F.toRest([L.lo[0] - 15, 0, 0])[0];
  const P = [],
    Q = [];
  let nl = 0,
    nn = 0;
  const K = io.K;
  for (let i = 0; i < io.n; i++) {
    const an = io.anchor(i);
    if (!an || an[0] < lo) continue;
    const q0 = F.toSkull(an);
    const nearNose = M.inside && O.noseFur > 0 && dist(q0, M.C) < 2.4 * M.hw;
    const nearLip = q0[0] > L.lo[0] - 10 && q0[1] > L.lo[1] - 14 && q0[1] < L.hi[1] + 14;
    if (!nearNose && !nearLip) continue;
    const id = io.id(i),
      r1 = h1(id, 1),
      r2 = h1(id, 2),
      r3 = h1(id, 3);
    for (let k = 0; k < K; k++) {
      P[k] = io.pt(i, k);
      Q[k] = F.toSkull(P[k]);
    }
    let scale = 1,
      alpha = 1,
      tint = 0,
      changed = false,
      flat = 0;
    if (nearNose) {
      const I = M.inside(q0);
      const out = I.past;
      if (out < -0.8 && I.d < 14) {
        alpha = 0;
        scale = 0.2;
      } else if (out < 5 && I.d < 14) {
        const k = ss(-0.5, 5, out + 1.5 * (r1 - 0.5));
        scale = mix(1, mix(0.5, 1, k), cl(O.noseFur));
      }
      if (scale < 1) nn++;
    }
    if (nearLip && alpha > 0) {
      const a = L.at(q0[0], q0[1], q0[2]),
        h = a.h,
        al = a.a,
        d = a.d,
        over = a.over,
        li = a.i;
      if (d < 12) {
        const sh = L.show(al) * (1 - ss(0, 3, over)),
          w = L.half(al),
          side = q0[2] < 0 ? -1 : 1;
        const grp = noise((al * L.tot) / 4, side * 5.1, 7.7);
        const core = (1 - ss(w * 0.5, w * 1.3, Math.abs(h))) * sh;
        const cross1 = h > 0 && h < w * 3.2 && (r1 < 0.16 * O.lipBreak * (0.6 + grp + 0.4) || r1 < (1 - sh) * 0.5);
        if (cross1 && sh > 0.05) {
          const up = L.up[li],
            n = L.nrm[li],
            tg = L.tan[li];
          let ln = 0;
          for (let k = 1; k < K; k++) ln += dist(Q[k], Q[k - 1]);
          ln = cl(Math.max(ln, h + w * 1.6), 3, 9) * (0.8 + 0.4 * r2);
          const dir = norm([
            -up[0] + tg[0] * (0.5 + 0.5 * r3),
            -up[1] + tg[1] * (0.5 + 0.5 * r3),
            (-up[2] + tg[2] * (0.5 + 0.5 * r3)) * side,
          ]);
          const ns = [n[0], n[1], n[2] * side];
          for (let k = 1; k < K; k++) {
            const t = k / (K - 1);
            P[k] = F.toRest(mad(mad(q0, dir, ln * t), ns, 0.9 * Math.sin(Math.PI * t * 0.8) + 0.3 * t));
          }
          changed = true;
          scale = 1;
          nl++;
        } else if (core > 0.02) {
          scale = Math.min(scale, mix(1, 0.35, core * O.lipOpen));
          alpha = Math.min(alpha, mix(1, 0.45, core * O.lipOpen));
          tint = core * O.lipTint * (0.7 + 0.5 * r2);
          nl++;
        } else if (h < 0 && h > -w * 4) {
          flat = 0.4 * sh * (1 - ss(w, w * 4, -h)) * O.lipOver;
        } else if (h > 0 && h < w * 3) tint = 0.25 * O.lipTint * sh * (1 - ss(w, w * 3, h)) * r3;
      }
    }
    if (scale === 1 && alpha === 1 && tint <= 0 && !changed && flat <= 0.01) continue;
    if (!changed && (scale < 1 || flat > 0.01)) {
      const n = io.nrm(i);
      for (let k = 1; k < K; k++) {
        let o = mul(sub(P[k], P[0]), scale);
        if (flat > 0) o = mad(o, n, -Math.max(0, dot(o, n)) * flat);
        P[k] = add(P[0], o);
      }
      changed = true;
    }
    if (changed) for (let k = 1; k < K; k++) io.set(i, k, P[k]);
    if (alpha < 1) io.alpha(i, alpha);
    if (tint > 0) for (let k = 0; k < K; k++) io.tint(i, k, cl(tint * mix(1, 0.8, k / (K - 1))), O.lipCol);
  }
  return { nl, nn };
}

export function packed(ctx, Pk) {
  const G = ctx._muzzle || KEEP;
  if (!G || !Pk?.head || !Pk.pts) return;
  const hu = view(Uint32Array, Pk.head),
    hf = view(Float32Array, Pk.head),
    pu = view(Uint32Array, Pk.pts),
    H = half(),
    K = Pk.K;
  const an = [0, 0, 0];
  const io = {
    n: Pk.nc,
    K,
    anchor: (i) => {
      const o = 12 * i;
      if (((hu[o + 11] >> 8) & 255) !== 0) return null;
      an[0] = hf[o + 4];
      an[1] = hf[o + 5];
      an[2] = hf[o + 6];
      return an;
    },
    id: (i) => (Pk.order ? Pk.order[i] : i),
    pt: (i, k) => {
      const o = 12 * i,
        p = 4 * (hu[o + 7] + k);
      return [hf[o + 4] + H[pu[p] & 0xffff], hf[o + 5] + H[pu[p] >>> 16], hf[o + 6] + H[pu[p + 1] & 0xffff]];
    },
    set: (i, k, P) => {
      const o = 12 * i,
        p = 4 * (hu[o + 7] + k);
      pu[p] = (h16(P[0] - hf[o + 4]) | (h16(P[1] - hf[o + 5]) << 16)) >>> 0;
      pu[p + 1] = ((pu[p + 1] & 0xffff0000) | h16(P[2] - hf[o + 6])) >>> 0;
    },
    nrm: (i) => {
      const w = hu[12 * i + 10];
      return norm([(w & 255) / 127.5 - 1, ((w >> 8) & 255) / 127.5 - 1, ((w >> 16) & 255) / 127.5 - 1]);
    },
    alpha: (i, a) => {
      const o = 12 * i + 10,
        w = hu[o];
      hu[o] = ((w & 0xffffff) | (q8(((w >>> 24) / 255) * a) << 24)) >>> 0;
    },
    tint: (i, k, t, c) => {
      const p = 4 * (hu[12 * i + 7] + k) + 2,
        w = pu[p];
      let o = w & 0xff000000;
      for (let j = 0; j < 3; j++) {
        const v = ((w >>> (8 * j)) & 255) / 255,
          l = v * v;
        o |= q8(Math.sqrt(mix(l, Math.min(l, c[j] * 1.6), t))) << (8 * j);
      }
      pu[p] = o >>> 0;
    },
  };
  const r = dress(G, io);
  if (ctx.fx.info.muzzle) ctx.fx.info.muzzle.fur = r;
  ctx._muzzle = KEEP = null;
}

export function preview(ctx) {
  const G = ctx._muzzle;
  if (!G) return;
  const { C, K, m } = ctx,
    list = ctx.strands[0];
  return dress(G, {
    n: list.length,
    K,
    anchor: (i) => g3(C.pos, K * list[i]),
    id: (i) => list[i],
    pt: (i, k) => g3(C.pos, K * list[i] + k),
    set: (i, k, P) => C.pos.set(P, 3 * (K * list[i] + k)),
    nrm: (i) => g3(C.nrm, list[i]),
    alpha: (i, a) => {
      C.opacity[list[i]] *= a;
    },
    tint: (i, k, t, c) => {
      for (let j = 0; j < 3; j++) {
        const o = 3 * (K * list[i] + k) + j;
        C.color[o] = mix(C.color[o], Math.min(C.color[o], c[j] * 1.6), t);
      }
    },
  });
}
