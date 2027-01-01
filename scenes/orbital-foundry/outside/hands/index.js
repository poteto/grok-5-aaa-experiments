import * as __G from '../../lib/l1gen.js';
import { print as __print } from '../../lib/l1genh.js';
import * as __L1 from '../../lib/l1snap.js';
//
//
//
// On an astro-b body: movers.push(...wearGloves(crew.A, { id: 'A' }).movers);
import {
  D2R,
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  norm,
  mix,
  lerp,
  clamp,
  sstep,
  perp,
  ID3,
  ap,
  apT,
  mm,
  rx,
  ry,
  rz,
  tr,
  m4,
  inv4,
  mul4,
  p4,
  raxis,
  toQ,
  partR,
} from './math.js';
import { ALL, DIGITS, FINGERS, NC, CUP, fi, chain, spine, cupOf, NS, S0, DS, makeShape, toObj } from './rig.js';
import { FREE, GRIPS, solveGrip, freeControls, seatFrame, easeTilt } from './poses.js';
import {
  buildGeo,
  computeNormals,
  palmPoint,
  BIND,
  B_HAND,
  B_ARM,
  B_MID,
  B_CUP,
  B_DIG,
  B_WR,
  NWR,
  NB,
  ND,
  REGION,
} from './mesh.js';
import { installSurface, GATE, fabricBits } from './surf.js';
import { palmLow } from './field.js';
import { wearMask } from './wear.js';
import {
  buildDense,
  buildFar,
  farNormals,
  makeDenseSkinner,
  smoothCage,
  departure,
  LEVELS,
  FAR,
  BIND_DENSE,
} from './dense.js';
import { fitSeat, wristFrom, wristLoad } from './seat.js';
import {
  NOW,
  wearGloves,
  bindMaker,
  astroGrips,
  astroInput,
  astroHand,
  astroSeat,
  ASTRO,
  TOOL_SEAT,
  toolGrip,
  wornGrips,
  isWorn,
  bindGloves,
  rolledGrip,
} from './astro.js';
import { SHOTS, energyOf } from './shots.js';
import { refitHands } from './x13clip-f2-hook-hands.js';
import { loadFits } from './baked.js';
import { ride } from './ride.js';
export {
  SHOTS,
  fitSeat,
  wristFrom,
  wristLoad,
  wearGloves,
  astroGrips,
  astroInput,
  astroHand,
  astroSeat,
  ASTRO,
  TOOL_SEAT,
  toolGrip,
  bindGloves,
};

export const POSES = ['relax', 'reach', 'rail', 'hook', 'tips', 'tool', 'strap', 'webbing', 'push', 'cushion', 'fist'];
export const ALIAS = {
  relaxed: 'relax',
  rest: 'relax',
  open: 'reach',
  handrail: 'rail',
  power: 'rail',
  fwd: 'rail',
  aft: 'rail',
  sill: 'rail',
  bar: 'rail',
  crossbar: 'rail',
  hooked: 'hook',
  light: 'tips',
  fingertip: 'tips',
  pistol: 'tool',
  pgt: 'tool',
  driver: 'tool',
  drill: 'tool',
  gun: 'tool',
  handle: 'strap',
  cargo: 'strap',
  unit: 'strap',
  battery: 'strap',
  oru: 'strap',
  web: 'webbing',
  soft: 'webbing',
  'soft-strap': 'webbing',
  softstrap: 'webbing',
  softStrap: 'webbing',
  'soft-handle': 'webbing',
  softhandle: 'webbing',
  softHandle: 'webbing',
  loop: 'webbing',
  bag: 'webbing',
  stowage: 'webbing',
  haul: 'webbing',
  carry: 'strap',
  lanyard: 'webbing',
  tether: 'webbing',
  belt: 'webbing',
  flat: 'push',
  press: 'push',
  palm: 'push',
  squeeze: 'cushion',
  shove: 'cushion',
  stuff: 'cushion',
  compress: 'cushion',
  'soft-press': 'cushion',
  softpress: 'cushion',
  softPress: 'cushion',
  'press-soft': 'cushion',
  cloth: 'cushion',
  forearm: 'cushion',
};
//
const canon = (n) =>
  n && typeof n === 'object'
    ? n.from && n.to
      ? 'rail'
      : n.size && n.size[1] < 0.015
        ? n.soft || n.webbing || n.flexible
          ? 'webbing'
          : 'strap'
        : canon(n.grip || n.kind || 'rail')
    : ALIAS[n] || n || 'relax';
export const LOOK = { fabric: [0.76, 0.755, 0.74], rubber: [0.33, 0.355, 0.38], rubberRough: 0.58, wear: 0.5 };

//
const under = (() => {
  const nx = 16,
    nz = 20,
    T = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) T[j * nx + i] = Math.min(0, palmLow(-0.045 + i * 0.006, 0.03 + j * 0.004));
  const f = (x, z) =>
    T[clamp(Math.round((z - 0.03) / 0.004), 0, nz - 1) * nx + clamp(Math.round((x + 0.045) / 0.006), 0, nx - 1)];
  f.key = 'm2';
  return f;
})();

const GEO = new Map();
function geoFor(o) {
  const k = JSON.stringify([o.lod, o.cuff, o.cuffRadius, o.gauntlet, o.disconnect]);
  if (!GEO.has(k)) GEO.set(k, buildGeo(o));
  return GEO.get(k);
}

const AX = {
  '+x': [1, 0, 0],
  '-x': [-1, 0, 0],
  '+y': [0, 1, 0],
  '-y': [0, -1, 0],
  '+z': [0, 0, 1],
  '-z': [0, 0, -1],
  x: [1, 0, 0],
  y: [0, 1, 0],
  z: [0, 0, 1],
};
const axis = (a) => (typeof a === 'string' ? AX[a.toLowerCase()] : norm(a));

//
function setX(M, b, R, t) {
  const o = b * 12;
  M[o] = R[0][0];
  M[o + 1] = R[1][0];
  M[o + 2] = R[2][0];
  M[o + 3] = t[0];
  M[o + 4] = R[0][1];
  M[o + 5] = R[1][1];
  M[o + 6] = R[2][1];
  M[o + 7] = t[1];
  M[o + 8] = R[0][2];
  M[o + 9] = R[1][2];
  M[o + 10] = R[2][2];
  M[o + 11] = t[2];
}
const frameOf = (T, n) => {
  const o = n * 12;
  return {
    o: [T[o], T[o + 1], T[o + 2]],
    R: [
      [T[o + 3], T[o + 4], T[o + 5]],
      [T[o + 6], T[o + 7], T[o + 8]],
      [T[o + 9], T[o + 10], T[o + 11]],
    ],
  };
};

const pack = (c) =>
  (Math.round(clamp(c[0]) * 255) |
    (Math.round(clamp(c[1]) * 255) << 8) |
    (Math.round(clamp(c[2]) * 255) << 16) |
    (255 << 24)) >>>
  0;

const FALLBACK = {
  12: { finish: 'brushed', finishId: 9, tint: [0.8, 0.8, 0.82] },
  16: { finish: 'anodised', finishId: 7, tint: [0.25, 0.5, 1.1] },
  13: { finish: 'paint-black', finishId: 3, tint: [1, 1, 1] },
};

const ROOT_FULL = 0.032;

//
//
//
function giveAt(G, w) {
  if (w >= 1) return G;
  const R = partR(G.q, w);
  return { R, t: sub(mix(G.from, G.to, w), ap(R, G.from)) };
}
const BEND_N = 24;
function bendChain(M, { zH, zA }, H, A, S) {
  const q = toQ(mm(tr(H), A));
  const p0 = add(S, ap(H, [0, 0, zH])),
    p3 = ap(A, [0, 0, zA]);
  const ang = Math.acos(clamp(dot(H[2], A[2]), -1, 1)),
    a2 = Math.min(ang, 2.4);
  const k = ang < 1e-3 ? 2 / 3 : ((4 / 3) * Math.tan(a2 / 4)) / Math.tan(a2 / 2);
  //
  const L = zH - zA,
    open = sstep(0.2, 1.4, ang);
  const h0 = lerp(zH, L * 0.62, open) * k,
    h1 = lerp(-zA, L * 0.62, open) * k;
  const p1 = madd(p0, H[2], -h0),
    p2 = madd(p3, A[2], h1);
  const pts = [],
    acc = [0];
  for (let i = 0; i <= BEND_N; i++) {
    const u = i / BEND_N,
      v = 1 - u,
      b0 = v * v * v,
      b1 = 3 * v * v * u,
      b2 = 3 * v * u * u,
      b3 = u * u * u;
    pts.push([0, 1, 2].map((j) => b0 * p0[j] + b1 * p1[j] + b2 * p2[j] + b3 * p3[j]));
    if (i) acc.push(acc[i - 1] + len(sub(pts[i], pts[i - 1])));
  }
  const tot = acc[BEND_N];
  let j = 0;
  for (let i = 0; i < NWR; i++) {
    const u = i / (NWR - 1),
      z = lerp(zH, zA, u);
    let R = H,
      at = p0;
    if (i === NWR - 1) {
      R = A;
      at = p3;
    } else if (i > 0) {
      const s = u * tot;
      while (j < BEND_N - 1 && acc[j + 1] < s) j++;
      const f = clamp((s - acc[j]) / (acc[j + 1] - acc[j] || 1));
      at = mix(pts[j], pts[j + 1], f);
      R = mm(H, partR(q, u));
      //
      const w = (j + f) / BEND_N,
        v = 1 - w;
      const tan = norm(
        [0, 1, 2].map((c) => -(v * v * (p1[c] - p0[c]) + 2 * v * w * (p2[c] - p1[c]) + w * w * (p3[c] - p2[c]))),
      );
      const ax = cross(R[2], tan),
        sn = len(ax);
      if (sn > 1e-6) R = mm(raxis(mul(ax, 1 / sn), Math.asin(Math.min(1, sn))), R);
    }
    setX(M, B_WR + i, R, sub(at, ap(R, [0, 0, z])));
  }
}

function makeSkinner(g, inv, cheap) {
  const n = g.n;
  const M = new Float32Array(NB * 12),
    D = new Float32Array(ND);
  const spines = [0, 1, 2, 3, 4].map(() => new Float32Array(NS * 12));
  const cP = new Float32Array(n * 3),
    cN = new Float32Array(n * 3);
  cP.set(g.P);
  cN.set(g.N);
  const used = [];
  for (let k = 0; k < 5; k++) used.push([]);
  {
    const seen = new Uint8Array(NB);
    for (let i = 0; i < g.bi.length; i++) if (g.bw[i] > 0) seen[g.bi[i]] = 1;
    for (let k = 0; k < 5; k++) for (let s = 0; s < NS; s++) if (seen[B_DIG + k * NS + s]) used[k].push(s);
  }
  //
  const cntI = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    let c = 0;
    while (c < 4 && g.bw[i * 4 + c] > 0) c++;
    cntI[i] = c;
  }
  const folds = !cheap && g.fd.some((v, i) => i & 1 && v !== 0);
  const hasF = (g.hasF ||= Uint8Array.from({ length: n }, (_, i) =>
    g.fd[i * 4 + 1] !== 0 || g.fd[i * 4 + 3] !== 0 ? 1 : 0,
  ));
  let last = null,
    lastR = null,
    from,
    lastNoN = false;
  function skin(st, { H: H0, A, M: Mi }, all, skipN) {
    //
    const key = st.key;
    const L1G = globalThis.__l1g;
    const noN = !!skipN && !st.fit?.post;
    if (key && key === last && !L1G?.fresh && (noN || !lastNoN)) {
      if (L1G) L1G.from = from;
      return lastR;
    }
    last = key;
    lastNoN = noN;
    from = L1G?.now;
    if (L1G) L1G.from = from;
    let H = H0,
      S = [0, 0, 0];
    if (st.give) {
      const G = giveAt(st.give, st.gw);
      H = mm(H0, G.R);
      S = ap(H0, G.t);
    }
    if (st.shift) S = add(S, ap(H0, st.shift));
    if (st.fit) {
      if (st.fit.R) {
        H = mm(st.fit.R, H);
        S = ap(st.fit.R, S);
      }
      S = add(S, st.fit.t);
    }
    setX(M, B_HAND, H, S);
    setX(M, B_ARM, A, [0, 0, 0]);
    setX(M, B_MID, Mi, [0, 0, 0]);
    bendChain(M, g.bend, H, A, S);
    for (let i = 0; i < 4; i++) {
      const C = cupOf(i, st.c[CUP]),
        R = C.R;
      setX(M, B_CUP + i, mm(H, R), add(S, ap(H, sub(C.piv, ap(R, C.piv)))));
    }
    const chains = [];
    const h00 = H[0][0],
      h01 = H[1][0],
      h02 = H[2][0],
      h10 = H[0][1],
      h11 = H[1][1],
      h12 = H[2][1],
      h20 = H[0][2],
      h21 = H[1][2],
      h22 = H[2][2];
    for (let k = 0; k < 5; k++) {
      const ch = chain(k, st.c);
      chains.push(ch);
      const T = spine(k, ch, spines[k], used[k]);
      if (folds)
        for (let q = 0; q < 3; q++) {
          const b = ch.bend[q] / D2R;
          D[k * 3 + q] = clamp((b - 10) / 70, -0.3, 1.3);
          D[15 + k * 3 + q] = clamp(1 - b / 60, -0.3, 1.2);
        }
      const I = inv[k],
        [i0, i1, i2] = I.Rt;
      //
      const q = k === 0 ? toQ(mm(ch.R[0], I.Rt)) : null;
      for (const s of used[k]) {
        const bi = B_DIG + k * NS + s,
          along = S0 + s * DS;
        if (q && along < ROOT_FULL) {
          const R = mm(H, partR(q, lerp(0.25, 1, sstep(0, ROOT_FULL, along))));
          setX(M, bi, R, add(S, sub(ap(H, I.o), ap(R, I.o))));
          continue;
        }
        const o = s * 12,
          m = bi * 12;
        const ax = T[o + 3],
          ay = T[o + 4],
          az = T[o + 5],
          bx = T[o + 6],
          by = T[o + 7],
          bz = T[o + 8],
          cx = T[o + 9],
          cy = T[o + 10],
          cz = T[o + 11];
        //
        const r00 = ax * i0[0] + bx * i0[1] + cx * i0[2],
          r10 = ay * i0[0] + by * i0[1] + cy * i0[2],
          r20 = az * i0[0] + bz * i0[1] + cz * i0[2];
        const r01 = ax * i1[0] + bx * i1[1] + cx * i1[2],
          r11 = ay * i1[0] + by * i1[1] + cy * i1[2],
          r21 = az * i1[0] + bz * i1[1] + cz * i1[2];
        const r02 = ax * i2[0] + bx * i2[1] + cx * i2[2],
          r12 = ay * i2[0] + by * i2[1] + cy * i2[2],
          r22 = az * i2[0] + bz * i2[1] + cz * i2[2];
        const a0 = h00 * r00 + h01 * r10 + h02 * r20,
          a1 = h00 * r01 + h01 * r11 + h02 * r21,
          a2 = h00 * r02 + h01 * r12 + h02 * r22;
        const a4 = h10 * r00 + h11 * r10 + h12 * r20,
          a5 = h10 * r01 + h11 * r11 + h12 * r21,
          a6 = h10 * r02 + h11 * r12 + h12 * r22;
        const a8 = h20 * r00 + h21 * r10 + h22 * r20,
          a9 = h20 * r01 + h21 * r11 + h22 * r21,
          a10 = h20 * r02 + h21 * r12 + h22 * r22;
        const px = I.o[0] + I.ax[0] * along,
          py = I.o[1] + I.ax[1] * along,
          pz = I.o[2] + I.ax[2] * along;
        const fx = T[o],
          fy = T[o + 1],
          fz = T[o + 2];
        M[m] = a0;
        M[m + 1] = a1;
        M[m + 2] = a2;
        M[m + 3] = S[0] + h00 * fx + h01 * fy + h02 * fz - (a0 * px + a1 * py + a2 * pz);
        M[m + 4] = a4;
        M[m + 5] = a5;
        M[m + 6] = a6;
        M[m + 7] = S[1] + h10 * fx + h11 * fy + h12 * fz - (a4 * px + a5 * py + a6 * pz);
        M[m + 8] = a8;
        M[m + 9] = a9;
        M[m + 10] = a10;
        M[m + 11] = S[2] + h20 * fx + h21 * fy + h22 * fz - (a8 * px + a9 * py + a10 * pz);
      }
    }
    D[30] = clamp(st.w.flex / 35, -0.5, 1.4);
    D[31] = clamp(-st.w.flex / 35, -0.5, 1.4);
    D[32] = st.c[CUP];
    //
    D[34] = clamp(st.w.dev / 20, -0.5, 1.4);
    D[33] = clamp(-st.w.dev / 20, -0.5, 1.4);
    const { P, N, bi, bw, fd, dN } = g,
      cnt = all ? n : g.nSoft;
    const SRC = cheap ? N : dN;
    for (let i = 0; i < cnt; i++) {
      const p = i * 3,
        q = i * 4;
      let x = P[p],
        y = P[p + 1],
        z = P[p + 2];
      if (folds && hasF[i]) {
        const dsp = D[fd[q]] * fd[q + 1] + D[fd[q + 2]] * fd[q + 3];
        x += N[p] * dsp;
        y += N[p + 1] * dsp;
        z += N[p + 2] * dsp;
      }
      let m = bi[q] * 12,
        w = bw[q];
      let X = w * (M[m] * x + M[m + 1] * y + M[m + 2] * z + M[m + 3]),
        Y = w * (M[m + 4] * x + M[m + 5] * y + M[m + 6] * z + M[m + 7]),
        Z = w * (M[m + 8] * x + M[m + 9] * y + M[m + 10] * z + M[m + 11]);
      if (!noN) {
        const u = SRC[p],
          v = SRC[p + 1],
          t = SRC[p + 2];
        cN[p] = M[m] * u + M[m + 1] * v + M[m + 2] * t;
        cN[p + 1] = M[m + 4] * u + M[m + 5] * v + M[m + 6] * t;
        cN[p + 2] = M[m + 8] * u + M[m + 9] * v + M[m + 10] * t;
      }
      for (let j = 1, c = cntI[i]; j < c; j++) {
        w = bw[q + j];
        m = bi[q + j] * 12;
        X += w * (M[m] * x + M[m + 1] * y + M[m + 2] * z + M[m + 3]);
        Y += w * (M[m + 4] * x + M[m + 5] * y + M[m + 6] * z + M[m + 7]);
        Z += w * (M[m + 8] * x + M[m + 9] * y + M[m + 10] * z + M[m + 11]);
      }
      cP[p] = X;
      cP[p + 1] = Y;
      cP[p + 2] = Z;
    }
    if (st.fit?.raw && !st.fit.post) {
      const plain = st.fit.pre?.(cP);
      if (!cheap && !noN) computeNormals(g, cP, cN, true, plain);
    } else if (st.fit?.post) {
      if (!cheap) {
        if (st.contact && st.cw > 0.02 && !st.fit.raw) press(st.contact, H, sstep(0.3, 0.9, st.cw), st.turn || 0, S);
        computeNormals(g, cP, cN, true);
      }
      st.fit.post(cP, cN, { chains, H, S, H0 });
    } else if (!cheap) {
      if (st.contact && st.cw > 0.02) press(st.contact, H, sstep(0.3, 0.9, st.cw), st.turn || 0, S);
      if (!noN) computeNormals(g, cP, cN, true);
    }
    if (all && !noN)
      for (let i = g.nSoft; i < n; i++) {
        const p = i * 3,
          v = ap(A, [N[p], N[p + 1], N[p + 2]]);
        cN[p] = v[0];
        cN[p + 1] = v[1];
        cN[p + 2] = v[2];
      }
    return (lastR = { chains, H, S, H0 });
  }
  //
  function press(G, H, amt, turn, Sh) {
    if (amt <= 0) return;
    const R = mm(H, turn ? mm(G.F.R, rx(turn * D2R)) : G.F.R),
      O = add(Sh, ap(H, G.F.o)),
      S = G.shape,
      skinGap = 0.0002;
    const [ax, ay, az] = R;
    if (S.kind === 'solid') {
      for (let i = 0; i < g.nHand; i++) {
        const p = i * 3,
          dx = cP[p] - O[0],
          dy = cP[p + 1] - O[1],
          dz = cP[p + 2] - O[2];
        const x = dx * ax[0] + dy * ax[1] + dz * ax[2],
          y = dx * ay[0] + dy * ay[1] + dz * ay[2],
          z = dx * az[0] + dy * az[1] + dz * az[2];
        if (S.bound && (Math.abs(x) > S.bound[0] || y < S.bound[1] || y > S.bound[2] || Math.abs(z) > S.bound[3]))
          continue;
        const d = S.sdf(x, y, z) - skinGap;
        if (d >= 0) continue;
        const e = 0.0005,
          gr = norm([
            S.sdf(x + e, y, z) - S.sdf(x - e, y, z),
            S.sdf(x, y + e, z) - S.sdf(x, y - e, z),
            S.sdf(x, y, z + e) - S.sdf(x, y, z - e),
          ]);
        const m = ap(R, mul(gr, Math.min(-d, 0.012) * amt));
        cP[p] += m[0];
        cP[p + 1] += m[1];
        cP[p + 2] += m[2];
        cN[p] = cN[p + 1] = cN[p + 2] = 0;
      }
      return;
    }
    const reach = S.kind === 'plane' ? 1 : Math.max(S.a, S.b) + 0.004 + (S.reach || 0),
      sink = G.def?.sink || 0;
    for (let i = 0; i < g.nHand; i++) {
      const p = i * 3,
        dx = cP[p] - O[0],
        dy = cP[p + 1] - O[1],
        dz = cP[p + 2] - O[2];
      const y = dx * ay[0] + dy * ay[1] + dz * ay[2];
      if (y > reach) continue;
      if (S.kind === 'plane') {
        const k = 0.004;
        if (sink) {
          if (y < 0) {
            const d = -y * 0.35 * amt;
            cP[p] += ay[0] * d;
            cP[p + 1] += ay[1] * d;
            cP[p + 2] += ay[2] * d;
          }
          continue;
        }
        if (y < k) {
          const ny = skinGap + (k - skinGap) * Math.exp((y - k) / (k - skinGap));
          const d = (ny - y) * amt;
          cP[p] += ay[0] * d;
          cP[p + 1] += ay[1] * d;
          cP[p + 2] += ay[2] * d;
          cN[p] = cN[p + 1] = cN[p + 2] = 0;
        }
        continue;
      }
      const z = dx * az[0] + dy * az[1] + dz * az[2];
      if (Math.abs(z) > reach || y < -reach) continue;
      const x = dx * ax[0] + dy * ax[1] + dz * ax[2];
      const d = S.sdf(x, y, z) - skinGap;
      if (d >= 0) continue;
      const e = 0.0005;
      let gy = S.sdf(x, y + e, z) - S.sdf(x, y - e, z),
        gz = S.sdf(x, y, z + e) - S.sdf(x, y, z - e);
      const l = Math.hypot(gy, gz) || 1;
      gy /= l;
      gz /= l;
      const m = Math.min(-d, 0.014) * amt;
      cP[p] += (ay[0] * gy + az[0] * gz) * m;
      cP[p + 1] += (ay[1] * gy + az[1] * gz) * m;
      cP[p + 2] += (ay[2] * gy + az[2] * gz) * m;
      cN[p] = cN[p + 1] = cN[p + 2] = 0;
    }
  }
  return { skin, cP, cN, M, D, press };
}

//
const DENSE = new Map();
const denseKey = (o, level) =>
  JSON.stringify([o.cuff, o.cuffRadius, o.gauntlet, o.disconnect, level, o.denseGain ?? 1, o.denseSeed ?? 1]);
function denseFor(g, o, level, rigid) {
  const k = denseKey(o, level) + (rigid ? 'r' : '');
  if (!DENSE.has(k))
    DENSE.set(
      k,
      buildDense(
        g,
        {
          cuff: o.cuff,
          cuffRadius: o.cuffRadius,
          gauntlet: o.gauntlet,
          disconnect: o.disconnect,
          gain: o.denseGain ?? 1,
          seed: o.denseSeed ?? 1,
          rigid,
        },
        level,
      ),
    );
  return DENSE.get(k);
}
//
const levelEdges = (d, level) => (d.edges ||= Float32Array.from(d.wear, (w) => 4 * (level + 1) + clamp(w)));
const STILL = { H: ID3(), A: ID3(), M: ID3() };
const restState = (c) => ({ c, w: { flex: 0, dev: 0, twist: 0 }, contact: null, cw: 0 });
/*                                               */
function denseRest(d, g, inv, still) {
  const k = still ? 'bound' : 'rest';
  if (!d[k] && d.src) {
    const S = denseRest(d.src, g, inv, still),
      P = new Float32Array(d.n * 3);
    for (let i = 0; i < d.n; i++) P.set(S.P.subarray(d.from[i] * 3, d.from[i] * 3 + 3), i * 3);
    d[k] = { P, N: farNormals(d, S.N) };
  }
  if (!d[k]) {
    const sk = makeSkinner(g, inv),
      ds = makeDenseSkinner(d);
    sk.skin(restState(g.restC || BIND), STILL, false);
    ds.run(sk.cP, sk.cN, sk.M, sk.D, still);
    ds.finish();
    d[k] = { P: ds.P, N: ds.N };
  }
  return d[k];
}
/*                                                                                                    */
function farFor(g, o, inv) {
  const k = denseKey(o, 'far');
  if (!DENSE.has(k)) {
    const d = denseFor(g, o, LEVELS.length - 1, false),
      sk = makeSkinner(g, inv),
      ds = makeDenseSkinner(d);
    const posed = (c) => {
      sk.skin(restState(c), STILL, false);
      ds.run(sk.cP, sk.cN, sk.M, sk.D, true);
      return ds.P.slice();
    };
    DENSE.set(k, buildFar(d, [posed(g.restC || BIND), posed(freeControls('fist'))], g.softIdx.length / 3));
  }
  return DENSE.get(k);
}
/* 
                                                                                                                 
                                                    
 */
function denseChain(g, o, inv, from = 0) {
  const tail = o.denseFar !== false,
    k = denseKey(o, 'chain' + from + (tail ? 'f' : ''));
  if (DENSE.has(k)) return DENSE.get(k);
  const whole = from && DENSE.get(denseKey(o, 'chain0' + (tail ? 'f' : '')));
  if (whole) return { ...whole, L: whole.L.slice(from) };
  if (typeof document !== 'undefined' && __G.active()) {
    const before = new Set(DENSE.keys());
    const out = __G.take(
      'hands',
      __hk(g, o, from),
      () => ({ g: { ...g }, o: __ho(o), from }),
      () => {
        __chain(g, o, inv, from, k, tail);
        const r = [];
        for (const [q, v] of DENSE) if (!before.has(q)) r.push([q, v]);
        return { out: r, g };
      },
      { hint: { from } },
    );
    if (out.g !== g) {
      const seen = new Set();
      const fix = (v) => {
        if (!v || typeof v !== 'object' || ArrayBuffer.isView(v) || seen.has(v)) return;
        seen.add(v);
        for (const q of Object.keys(v)) {
          if (v[q] === out.g) v[q] = g;
          else fix(v[q]);
        }
      };
      fix(out.out);
    }
    for (const [q, v] of out.out) if (!DENSE.has(q)) DENSE.set(q, v);
    return DENSE.get(k);
  }
  return __chain(g, o, inv, from, k, tail);
}
function __chain(g, o, inv, from, k, tail) {
  const L = [];
  for (let i = from; i < LEVELS.length; i++) {
    const d = denseFor(g, o, i, false);
    L.push({ d, ...denseRest(d, g, inv, true), error: 0, code: i });
  }
  for (let i = 1; i < L.length; i++)
    L[i].error = Math.max(departure(L[0].P, L[0].d.idx, L[i].P, L[i].d.idx), L[i - 1].error * 1.3 + 0.0002);
  //
  //
  const bias = o.denseBias ?? (L.length > 1 ? clamp(L[1].error / 0.0016, 0.15, 1) : 0.4);
  const far = Math.max((L[L.length - 1]?.error || 0) * 1.1, 0.003 * bias);
  if (tail)
    farFor(g, o, inv).forEach((d, i) => {
      const R = denseRest(d, g, inv, true),
        ref = L[0];
      //
      const error = !ref
        ? 0
        : Math.max(i ? Math.max(d.cut * 1.5, d.level.at * bias) : Math.max(far, d.cut), L[L.length - 1].error * 1.3);
      L.push({ d, ...R, error, code: LEVELS.length + i });
    });
  const r = { L, far, bias, tail };
  DENSE.set(k, r);
  return r;
}
const __hk = (g, o, from) =>
  denseKey(o, 'chain' + from + (o.denseFar !== false ? 'f' : '')) +
  JSON.stringify([
    o.lod,
    o.denseBias,
    __print([g.P, g.N, g.UV, g.AO, g.wear, g.idx, g.fd, g.parts, g.restC, g.frames, g.bi, g.bw]),
  ]);
const __ho = (o) => {
  const r = {};
  for (const k of [
    'lod',
    'cuff',
    'cuffRadius',
    'gauntlet',
    'disconnect',
    'denseGain',
    'denseSeed',
    'denseBias',
    'denseFar',
  ])
    if (o[k] !== undefined) r[k] = o[k];
  return r;
};
export function l1run({ g, o, from }) {
  const inv = g.frames.map((F) => ({ Rt: tr(F.R), o: F.o, ax: F.R[2] }));
  const before = new Set(DENSE.keys());
  denseChain(g, o, inv, from);
  const out = [];
  for (const [k, v] of DENSE) if (!before.has(k)) out.push([k, v]);
  return { out, g };
}
const ALL_LEVELS = [...LEVELS, ...FAR];
const denseMode = (v) =>
  v === false || v === 'off' || v === 'none' || v === 'base'
    ? { off: true }
    : typeof v === 'number'
      ? { draw: clamp(v | 0, 0, ALL_LEVELS.length - 1) }
      : ALL_LEVELS.some((l) => l.name === v)
        ? { draw: ALL_LEVELS.findIndex((l) => l.name === v) }
        : {};
/*                                                                                */
function pressDense(d, P, G, H, amt, turn, Sh) {
  if (amt <= 0 || G.def?.sink) return;
  const R = mm(H, turn ? mm(G.F.R, rx(turn * D2R)) : G.F.R),
    O = add(Sh, ap(H, G.F.o)),
    S = G.shape,
    gap = 0.0002,
    [ax, ay, az] = R;
  const flat = S.kind === 'plane',
    solid = S.kind === 'solid',
    reach = flat || solid ? 1 : Math.max(S.a, S.b) + 0.004 + (S.reach || 0);
  for (let q = 0; q < d.uniq.length; q++) {
    const i = d.uniq[q];
    if (i >= d.nHand) break;
    const p = i * 3,
      dx = P[p] - O[0],
      dy = P[p + 1] - O[1],
      dz = P[p + 2] - O[2],
      y = dx * ay[0] + dy * ay[1] + dz * ay[2];
    if (y > reach) continue;
    if (flat) {
      const k = 0.0015;
      if (y < k) {
        const m = (gap + (k - gap) * Math.exp((y - k) / (k - gap)) - y) * amt;
        P[p] += ay[0] * m;
        P[p + 1] += ay[1] * m;
        P[p + 2] += ay[2] * m;
      }
      continue;
    }
    const z = dx * az[0] + dy * az[1] + dz * az[2];
    if (Math.abs(z) > reach || y < -reach) continue;
    const x = dx * ax[0] + dy * ax[1] + dz * ax[2];
    if (solid && S.bound && (Math.abs(x) > S.bound[0] || y < S.bound[1] || y > S.bound[2] || Math.abs(z) > S.bound[3]))
      continue;
    const e0 = S.sdf(x, y, z) - gap;
    if (e0 >= 0) continue;
    const e = 0.0005,
      gr = norm([
        solid ? S.sdf(x + e, y, z) - S.sdf(x - e, y, z) : 0,
        S.sdf(x, y + e, z) - S.sdf(x, y - e, z),
        S.sdf(x, y, z + e) - S.sdf(x, y, z - e),
      ]);
    const m = ap(R, mul(gr, Math.min(-e0, 0.014) * amt));
    P[p] += m[0];
    P[p + 1] += m[1];
    P[p + 2] += m[2];
  }
}

const DEFAULTS = {};
/*                                                                        */
export function extend(q, ctx, C) {
  if (DEFAULTS.shader !== false) installSurface(LOOK);
  //
  try {
    if (C?.built?.astro && DEFAULTS.bind !== false)
      bindGloves(C.built.astro, {
        shot: C.shot || ctx?.shot,
        energy: energyOf(C.energy, C.cfg?.energy, ctx?.cfg?.energy),
        duration: C.duration || ctx?.duration || ctx?.dur || C.cfg?.duration,
        events: C.built.astro.events,
        route: C.route || ctx?.route,
        handles: C.built.soft?.grips,
        soft: C.built.soft,
        cam: typeof C.cam === 'function' && DEFAULTS.show !== false ? (t) => C.cam(t) : undefined,
      });
  } catch (e) {
    console.warn('[hands] binding skipped:', e?.message || e);
  }
  const top = globalThis.__cfg || {},
    on =
      top.handsContact ??
      top.outside?.handsContact ??
      C?.cfg?.handsContact ??
      ctx?.cfg?.handsContact ??
      top.hands?.contact ??
      C?.cfg?.hands?.contact ??
      ctx?.cfg?.hands?.contact;
  if (C?.built?.astro && C.items && on !== false && DEFAULTS.bind !== false) {
    const run = () => {
      try {
        const fl = top.handsFlatten ?? top.outside?.handsFlatten ?? C?.cfg?.handsFlatten ?? ctx?.cfg?.handsFlatten;
        refitHands(C, { refit: on === 'live', flat: !(fl === false || on === 'pose') });
      } catch (e) {
        console.warn('[hands] contact layer skipped:', e?.message || e);
      }
    };
    //
    if (C.__handsLast) C.__handsLast.run = run;
    else run();
  }
}
/*                                                                 */
function keepLast(C) {
  if (!C || (!C.outside && !C.items)) return;
  const L = (C.later ||= []),
    last = { run: null };
  const hook = () => {
    const f = last.run;
    last.run = null;
    if (f) f();
  };
  try {
    Object.defineProperty(L, '__lastHook', { configurable: true, value: hook }); /*fastiter*/
    Object.defineProperty(C, '__handsLast', { configurable: true, value: last });
  } catch {}
}

export function makeGlove(side = 'R', opts = {}) {
  if (typeof side === 'object') {
    opts = side;
    side = opts.side || 'R';
  }
  const left = /^l/i.test(String(side));
  //
  const worn = opts.astro ?? isWorn(opts);
  const fit0 = worn
    ? { cuff: ASTRO.cuff, cuffRadius: ASTRO.cuffRadius, disconnect: 'collar', look: { fabric: ASTRO.fabric } }
    : {};
  const o = {
    lod: 1,
    cuff: 0.12,
    cuffRadius: 0.072,
    gauntlet: true,
    disconnect: true,
    scale: 1,
    anchor: 'forearm',
    ...fit0,
    ...DEFAULTS,
    ...opts,
  };
  if (worn) {
    o.astro = true;
    o.look = { ...fit0.look, ...(DEFAULTS.look || {}), ...(opts.look || {}) };
    if (o.cheap == null && o.lod >= 2) o.cheap = true;
  }
  if (worn || o.tool)
    o.grips = { ...(worn ? wornGrips(o.tool ?? DEFAULTS.tool) : { tool: toolGrip(o.tool) }), ...(o.grips || {}) };
  //
  if (o.cheap) {
    if (opts.lod == null) o.lod = Math.max(2, DEFAULTS.lod ?? 1);
    o.rate ??= 20;
  }
  o.lod = clamp(Math.round(o.lod), 0, 3);
  const cheap = o.cheap ?? o.lod >= 3;
  const look = { ...LOOK, ...(o.look || {}) };
  if (o.shader !== false) installSurface(look);
  //
  //
  const dm = denseMode(o.dense),
    denseL = dm.draw ?? -1,
    live = !dm.off && denseL < 0 && !cheap && o.lod === 1 && o.shader !== false && o.shader !== 'shared';
  if (denseL >= 0) o.lod = 1;
  const g0 = geoFor(o),
    g = denseL >= 0 || live ? smoothCage(g0, live ? BIND_DENSE : null) : g0;
  const sc = o.scale;
  //
  const fwd = axis(o.frame?.forward || '+z'),
    up = perp(fwd, axis(o.frame?.up || '+y'));
  const OUT = [cross(up, fwd), up, fwd]; //
  const mir = left ? -1 : 1;
  const C2O = [mul(OUT[0], mir * sc), mul(OUT[1], sc), mul(OUT[2], sc)];
  const off = o.offset || [0, 0, 0];
  const toOut = (p) => add(ap(C2O, p), off);
  const dirOut = (d) => norm(ap(C2O, d));
  //
  const grips = {};
  const gripOf = (n) =>
    (grips[n] ||= GRIPS[n]
      ? solveGrip(n, o.grips?.[n] || {}, under)
      : { ...solveGrip(o.grips[n].base || 'rail', o.grips[n], under), name: n });
  const free = { relax: freeControls('relax'), reach: freeControls('reach'), fist: freeControls('fist') };
  const ctl = (n) => free[n] || (GRIPS[n] || o.grips?.[n] ? gripOf(n).c : free.relax);
  const inv = g.frames.map((F) => ({ Rt: tr(F.R), o: F.o, ax: F.R[2] }));
  //
  const xf = (src, dst, cnt, isN) => {
    const a = C2O[0],
      b = C2O[1],
      c = C2O[2],
      k = isN ? 1 / sc : 1,
      t = isN ? [0, 0, 0] : off;
    const a0 = a[0],
      a1 = a[1],
      a2 = a[2],
      b0 = b[0],
      b1 = b[1],
      b2 = b[2],
      c0 = c[0],
      c1 = c[1],
      c2 = c[2],
      t0 = t[0],
      t1 = t[1],
      t2 = t[2];
    for (let i = 0, e = cnt * 3; i < e; i += 3) {
      const x = src[i],
        y = src[i + 1],
        z = src[i + 2];
      dst[i] = (a0 * x + b0 * y + c0 * z) * k + t0;
      dst[i + 1] = (a1 * x + b1 * y + c1 * z) * k + t1;
      dst[i + 2] = (a2 * x + b2 * y + c2 * z) * k + t2;
    }
    return dst;
  };
  if (!g.rest) {
    const sk = makeSkinner(g, inv);
    sk.skin(restState(g.restC || BIND), STILL, false);
    g.rest = { P: sk.cP.slice(), N: sk.cN.slice() };
    //
    const still = { H: ID3(), A: ID3(), M: ID3() },
      w0 = { flex: 0, dev: 0, twist: 0 };
    g.wear =
      g0.wear ||
      wearMask(g, (c) => {
        sk.skin({ c, w: w0, contact: null, cw: 0 }, still, false);
        return sk.cP;
      });
  }
  //
  const dg =
      denseL >= LEVELS.length
        ? farFor(g, o, inv)[denseL - LEVELS.length]
        : denseL >= 0
          ? denseFor(g, o, denseL, true)
          : null,
    G = dg || g,
    n = G.n;
  if (dg) denseRest(dg, g, inv, false);
  const indices = Uint32Array.from(G.idx);
  //
  let order = null;
  if (left) {
    for (let i = 0; i < indices.length; i += 3) {
      const t = indices[i + 1];
      indices[i + 1] = indices[i + 2];
      indices[i + 2] = t;
    }
    const seen = new Uint8Array(n);
    order = new Int32Array(n);
    let c = 0;
    for (const v of indices)
      if (!seen[v]) {
        seen[v] = 1;
        order[c++] = v;
      }
  }
  const restP = xf(G.rest.P, new Float32Array(n * 3), n),
    restN = xf(G.rest.N, new Float32Array(n * 3), n, true);
  //
  const variant = (o.variant ?? (left ? 1 : 0)) & 15;
  //
  const tone = ((pack(look.rubber) & 0xffffff) | ((variant | (look.clay || o.clay ? 64 : 0)) << 24)) >>> 0;
  const relief = look.relief != null ? clamp(Math.round(look.relief / 0.4), 1, 7) << 5 : 0;
  const parts = G.parts.map((p, i) => {
    const fb =
      FALLBACK[p.region] ||
      (p.rubber
        ? { finish: 'paint-grey', finishId: 1, tint: look.rubber.map((v) => v / 0.22) }
        : {
            finish: 'mli-cloth',
            finishId: 4,
            tint: [look.fabric[0] / 0.67, look.fabric[1] / 0.64, look.fabric[2] / 0.56],
          });
    const q = {
      id: i,
      name: p.name,
      group: 'root',
      start: p.start,
      count: p.count,
      ...fb,
      emit: [0, 0, 0],
      role: null,
      age: 0.2,
      contact: 0,
      seed: 0.37,
      flags: 2 | 8,
      extent: [0, 0],
    };
    const band = left ? [0.1, 0.25, 0.6] : [0.6, 0.16, 0.08];
    q.fxSurface =
      p.region === REGION.metal
        ? { family: 'shell', color: [0.6, 0.61, 0.63], rough: 0.54, metal: 1 }
        : p.region === REGION.accent
          ? { family: 'shell', color: band, rough: 0.55, metal: 1 }
          : p.region === REGION.dark
            ? { family: 'suit', kind: 'rubber', color: [0.035, 0.035, 0.037], rough: 0.55 }
            : p.rubber
              ? { family: 'suit', kind: 'rubber', color: look.rubber, rough: look.rubberRough, wear: look.wear }
              : {
                  family: 'suit',
                  kind: p.region === REGION.strap ? 'stretch' : 'fabric',
                  color: look.fabric,
                  weave: 0.0012,
                  sheen: 0.5,
                  folds: 0.3,
                  wear: look.wear,
                };
    q.contact = 0;
    //
    if (o.fxSurface === false || (o.shader !== false && o.shader !== 'shared' && !o.fxSurface)) q.fxSurface = false;
    if (o.shader !== false && o.shader !== 'shared')
      Object.assign(q, {
        glove: true,
        user: [
          ((GATE << 24) |
            ((look.flat ? 1 : 0) << 16) |
            fabricBits(look.fabric) |
            (Math.round(clamp(look.wear) * 255) << 8) |
            relief |
            p.region) >>>
            0,
          p.region === REGION.accent ? pack(band) : tone,
        ],
        extra: p.extra,
      });
    if (o.materials?.[p.name]) Object.assign(q, o.materials[p.name]);
    return q;
  });
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n * 3; i++) {
    const k = i % 3;
    lo[k] = Math.min(lo[k], restP[i]);
    hi[k] = Math.max(hi[k], restP[i]);
  }
  const model = {
    name: (o.name || `emu-glove-${left ? 'L' : 'R'}-${o.lod}`) + (dg ? '-' + dg.level.name : ''),
    mesh: {
      positions: restP,
      normals: restN,
      uvs: G.UV,
      indices,
      ao: G.AO,
      edges:
        o.shader !== false && o.shader !== 'shared'
          ? dg
            ? levelEdges(dg, denseL)
            : G.wear
          : new Float32Array(n).fill(100),
    },
    parts,
    bounds: { min: lo, max: hi },
    meta: { glove: true },
  };
  let settle = null;
  if (live) {
    const covered = g.parts.filter((p) => !p.rigid).map((p) => p.name);
    //
    const gk = denseKey(o, JSON.stringify(['gen', C2O, off, o.denseBias, o.denseFar !== false])),
      made = new Map();
    const levels = (from = 0) => {
      if (made.has(from)) return made.get(from);
      const C = denseChain(g, o, inv, from);
      const r = {
        ...(C.tail ? { far: 'last' } : { farError: C.far * sc }),
        bias: C.bias,
        levels: C.L.map((l, i) => {
          const d = l.d,
            I = Uint32Array.from(d.idx);
          if (left)
            for (let t = 0; t < I.length; t += 3) {
              const q = I[t + 1];
              I[t + 1] = I[t + 2];
              I[t + 2] = q;
            }
          return {
            positions: xf(l.P, new Float32Array(d.n * 3), d.n),
            normals: xf(l.N, new Float32Array(d.n * 3), d.n, true),
            uvs: d.UV,
            edges: levelEdges(d, l.code),
            ao: d.AO,
            indices: I,
            partIds: d.partOf,
            error: i ? l.error * sc : 0,
          };
        }),
      };
      made.set(from, r);
      return r;
    };
    //
    const start = (info) => {
      //
      const px = ((info?.pixel ?? 0.0012) / sc) * 0.9,
        tail = o.denseFar !== false;
      let from = px >= 0.0016 && o.denseBias == null ? 1 : 0;
      if (tail && px >= FAR[0].at) from = LEVELS.length;
      else if (!from) {
        const C = denseChain(g, o, inv);
        while (from < LEVELS.length - 1 && C.L[from + 1].error / C.bias <= px) from++;
      }
      return from;
    };
    if (!DENSE.has(gk)) {
      DENSE.set(gk, (info) => levels(start(info)));
      if (__G.active()) __G.early('hands', __hk(g, o, 0), (h) => ({ g: { ...g }, o: __ho(o), from: h.from }));
    }
    //
    settle = (mask, models) => {
      const own = {
        ...model.dense,
        build: (info) => {
          const from = start(info),
            r = levels(from),
            C = denseChain(g, o, inv, from);
          try {
            return { ...r, levels: r.levels.map((l, i) => ride(l, C.L[i].d, g, mask, info?.base, gk + C.L[i].code)) };
          } catch (e) {
            console.warn('[hands] levels left as built:', e?.message || e);
            return r;
          }
        },
      };
      for (const m of [model, ...models]) if (m?.dense) m.dense = own;
    };
    model.dense = {
      build: DENSE.get(gk),
      ...(covered.length < g.parts.length ? { parts: covered } : {}),
      bind: 'cage',
      group: 'glove',
      flat: ['edges'],
      ...(o.denseFar !== false ? { reach: sc, far: 'last' } : { reach: 0.003 * sc, far: 'base' }),
      shadow: 'same',
      team: 'owner',
    };
  }
  //
  const wristRot = (w, k = 1) => {
    //
    return mm(rz(-w.twist * k * D2R), mm(ry(-w.dev * k * D2R), rx(w.flex * k * D2R)));
  };
  function resolve(inp = {}) {
    if (typeof inp === 'string') inp = { pose: inp };
    const c = new Float64Array(NC);
    let contact = null,
      cw = 0,
      name = null;
    const mixIn = (src, w) => {
      for (let i = 0; i < NC; i++) c[i] += src[i] * w;
    };
    const note = (nm, w) => {
      if (!free[nm] && (GRIPS[nm] || o.grips?.[nm]) && w > cw) {
        contact = gripOf(nm);
        cw = w;
      }
    };
    if (inp.weights) {
      let tot = 0;
      for (const k in inp.weights) tot += Math.max(0, inp.weights[k]);
      for (const k in inp.weights) {
        const w = Math.max(0, inp.weights[k]) / (tot || 1);
        mixIn(ctl(canon(k)), w);
        note(canon(k), w);
      }
      if (!tot) c.set(free.relax);
    } else if (inp.from || inp.to) {
      const a = canon(inp.from || 'relax'),
        b = canon(inp.to || 'relax'),
        t = clamp(inp.blend ?? 0);
      const A = ctl(a),
        B = ctl(b);
      stagger(c, A, B, t, inp.stagger ?? 1);
      note(a, 1 - t);
      note(b, t);
      name = t < 0.5 ? a : b;
    } else {
      if (inp.pose) {
        name = canon(inp.pose);
        c.set(ctl(name));
        note(name, 1);
      } else if (inp.curl != null) {
        const u = clamp(inp.curl);
        if (u < 0.35) {
          const t = u / 0.35;
          mixIn(free.reach, 1 - t);
          mixIn(free.relax, t);
        } else {
          const t = (u - 0.35) / 0.65;
          mixIn(free.relax, 1 - t);
          mixIn(free.fist, t);
        }
      } else c.set(free.relax);
      let hold = inp.hold || inp.object || 'rail',
        amt = inp.grip ?? 0;
      if (typeof amt === 'string') {
        hold = amt;
        amt = inp.amount ?? 1;
      }
      hold = canon(hold);
      amt = clamp(amt);
      if (amt > 0) {
        const A = Float64Array.from(c);
        let B = ctl(hold);
        if (inp.mix && inp.mix.w > 0) {
          const C = ctl(canon(inp.mix.hold)),
            u = inp.mix.w;
          B = B.map((v, i) => v + (C[i] - v) * u);
        }
        stagger(c, A, B, amt, inp.stagger ?? 1);
        if (amt >= cw) {
          cw = 0;
          contact = null;
          note(hold, amt);
        }
        if (amt > 0.5) name = hold;
      }
    }
    //
    if (inp.fingers)
      DIGITS.forEach((d, k) => {
        const v = inp.fingers[d] ?? inp.fingers[k];
        if (v == null) return;
        if (typeof v === 'number') {
          if (k === 0) {
            c[3] += v * 25;
            c[4] += v * 35;
            c[1] += v * 10;
          } else {
            const q = fi(k - 1);
            c[q + 1] += v * 35;
            c[q + 2] += v * 40;
            c[q + 3] += v * 25;
          }
        } else {
          const q = k === 0 ? 0 : fi(k - 1);
          if (Array.isArray(v)) v.forEach((x, j) => (c[q + j] += x));
          else if (k === 0) {
            c[0] += v.swing || 0;
            c[1] += v.lift || 0;
            c[2] += v.roll || 0;
            c[3] += v.flex || 0;
            c[4] += v.tip || 0;
          } else {
            c[q] += v.spread || 0;
            c[q + 1] += v.mcp || 0;
            c[q + 2] += v.pip || 0;
            c[q + 3] += v.dip || 0;
            c[q + 4] += v.twist || 0;
          }
        }
      });
    if (inp.spread) for (let i = 0; i < 4; i++) c[fi(i)] += inp.spread * [8, 2, -4, -10][i];
    if (inp.trigger && (contact?.name === 'tool' || contact?.def.base === 'tool')) {
      const q = fi(0),
        k = clamp(inp.trigger, -1, 1.5) * cw;
      //
      c[q + 1] += 5 * k;
      c[q + 2] += 9 * k;
      c[q + 3] += 5 * k;
    }
    if (inp.squeeze)
      for (let i = 0; i < 4; i++) {
        c[fi(i) + 1] += 3 * inp.squeeze;
        c[fi(i) + 2] += 3 * inp.squeeze;
      }
    //
    if (inp.strain && contact) {
      const k = clamp(inp.strain, -1, 1.5) * cw;
      for (let i = 0; i < 4; i++) {
        c[fi(i) + 1] += 1.5 * k;
        c[fi(i) + 2] += 3 * k;
        c[fi(i) + 3] += 3 * k;
      }
      c[3] += 3 * k;
      c[4] += 5 * k;
      c[CUP] += 0.1 * k;
      c[CUP + 1] += 0.02 * k;
      c[CUP + 2] += 0.015 * k;
    }
    const w0 = inp.wrist || {},
      wd = worn ? {} : contact?.def.wrist || {},
      wk = contact ? sstep(0, 1, cw) : 0;
    const w = {
      flex: clamp((w0.flex || 0) + (wd.flex || 0) * wk, -45, 45),
      dev: clamp(w0.dev ?? w0.ulnar ?? 0, -20, 20),
      twist: clamp(w0.twist || 0, -90, 90),
    };
    let arm = null;
    if (worn && !inp.arm && inp.wrist) {
      //
      w.flex = w0.flex || 0;
      w.dev = w0.dev ?? w0.ulnar ?? 0;
      const a = w.flex * D2R,
        b = w.dev * D2R,
        f = [Math.sin(b), Math.sin(a) * Math.cos(b), Math.cos(a) * Math.cos(b)];
      const ax = cross([0, 0, 1], f),
        sn = len(ax);
      arm = sn > 1e-6 ? raxis(mul(ax, 1 / sn), Math.atan2(sn, f[2])) : ID3();
      if (w.twist) arm = mm(arm, rz(w.twist * D2R));
    } else if (inp.arm) {
      //
      const A = inp.arm,
        toC = (v) => {
          const q = apT([OUT[0], OUT[1], OUT[2]], v);
          return [q[0] * mir, q[1], q[2]];
        };
      const cols =
        A.length === 16 || (A.length === 12 && !A[0].length)
          ? [
              [A[0], A[1], A[2]],
              [A[4], A[5], A[6]],
              [A[8], A[9], A[10]],
            ]
          : A;
      //
      const X = toC(ap(cols, mul(OUT[0], mir))),
        Y = toC(ap(cols, OUT[1])),
        Z = toC(ap(cols, OUT[2]));
      arm = [norm(X), norm(Y), norm(Z)];
      const f = arm[2];
      w.flex = Math.atan2(f[1], f[2]) / D2R;
      w.dev = Math.asin(clamp(f[0], -1, 1)) / D2R;
    }
    const st = {
      c,
      contact: inp.contact === false ? null : contact,
      cw,
      w,
      name,
      arm,
      turn: inp.turn || 0,
      give: contact?.give || null,
      gw: contact?.give ? sstep(0, 0.8, cw) : 0,
    };
    //
    if (inp.shift && contact) st.shift = mul(inp.shift, sstep(0.3, 1, cw));
    if (o.cache !== false) {
      let key =
        (contact ? contact.name + ((cw * 200) | 0) + ':' + (st.turn | 0) + (st.contact ? '' : 'n') : '') +
        ':' +
        ((w.flex * 4) | 0) +
        ',' +
        ((w.dev * 4) | 0) +
        ',' +
        ((w.twist * 4) | 0);
      if (st.shift) key += '>' + st.shift.map((v) => (v * 2000) | 0);
      if (arm) key += ':' + arm[1].map((v) => (v * 400) | 0) + ',' + arm[2].map((v) => (v * 400) | 0);
      for (let i = 0; i < NC; i++) key += ',' + ((c[i] * (i >= CUP ? (i === 29 ? 5000 : 200) : 5)) | 0);
      st.key = key;
    }
    return st;
  }
  //
  function stagger(c, A, B, t, s) {
    const lag = [0.1, 0.12, 0.07, 0.03, 0.0];
    for (let k = 0; k < 5; k++) {
      const L = lag[k] * s,
        u = clamp((t - L) / (1 - 0.12 * s || 1));
      const e = s ? u : t;
      const a = k === 0 ? 0 : fi(k - 1),
        m = k === 0 ? 6 : 5;
      for (let j = 0; j < m; j++) c[a + j] = A[a + j] + (B[a + j] - A[a + j]) * e;
    }
    for (let i = CUP; i < NC; i++) c[i] = A[i] + (B[i] - A[i]) * t;
  }
  //
  function roots(w, arm) {
    if (arm) {
      const q = toQ(arm);
      if (o.anchor === 'hand') return { H: ID3(), A: arm, M: partR(q, 0.5) };
      return { H: tr(arm), A: ID3(), M: tr(partR(q, 0.5)) };
    }
    const R = wristRot(w);
    if (o.anchor === 'hand') {
      const Ri = tr(R);
      return { H: ID3(), A: Ri, M: tr(wristRot(w, 0.5)) };
    }
    return { H: R, A: ID3(), M: wristRot(w, 0.5) };
  }
  const sk = makeSkinner(g, inv, cheap);
  let cP = sk.cP,
    cN = sk.cN,
    skin = (st, q) => sk.skin(st, roots(st.w, st.arm), o.anchor === 'hand', q);
  if (dg) {
    const ds = makeDenseSkinner(dg);
    let last = null;
    cP = ds.P;
    cN = ds.N;
    skin = (st) => {
      const r = sk.skin(st, roots(st.w, st.arm), o.anchor === 'hand');
      if (st.key && st.key === last) return r;
      last = st.key;
      ds.run(sk.cP, sk.cN, sk.M, sk.D);
      if (st.fit?.post) st.fit.dense?.(dg, ds.P);
      else if (st.contact && st.cw > 0.02)
        pressDense(dg, ds.P, st.contact, r.H, sstep(0.3, 0.9, st.cw), st.turn || 0, r.S);
      ds.finish();
      return r;
    };
  }
  //
  function gripInfo(G, H = ID3()) {
    const F = G.out || G.F,
      R = mm(H, F.R),
      origin = toOut(ap(H, F.o));
    const axisD = dirOut(R[0]),
      upD = dirOut(R[1]),
      fwdD = dirOut(R[2]);
    //
    const X = cross(upD, fwdD);
    const matrix = m4([X, upD, fwdD], origin);
    const spec = G.spec;
    return {
      name: G.name,
      matrix,
      inverse: inv4(matrix),
      origin,
      axis: axisD,
      up: upD,
      forward: fwdD,
      kind: G.shape.kind,
      size: spec.size ? [spec.size[0] * sc, spec.size[1] * sc] : null,
      round: spec.round != null ? spec.round * sc : null,
      length: spec.length ? spec.length * sc : null,
    };
  }
  const jointsOf = (chains, H, S = [0, 0, 0]) => {
    const J = { wrist: toOut([0, 0, 0]), palm: toOut(add(S, ap(H, [0, -0.02, 0.065]))) };
    chains.forEach((ch, k) => {
      J[DIGITS[k]] = ch.P.map((p) => toOut(add(S, ap(H, p))));
    });
    return J;
  };
  const outP = Float32Array.from(restP),
    outN = Float32Array.from(restN);
  const glove = {
    side: left ? 'L' : 'R',
    model,
    opts: o,
    geometry: { positions: outP, normals: outN, uvs: G.UV, indices, ao: G.AO, wear: G.wear, parts },
    positions: outP,
    normals: outN,
    indices,
    uvs: G.UV,
    parts,
    vertexCount: n,
    triangles: indices.length / 3,
    info: {
      length: 0.222 * sc,
      breadth: 0.11 * sc,
      cuffEnd: toOut([0, 0, -o.cuff]),
      cuffRadius: o.cuffRadius * sc,
      sleeveRadius: (o.cuffRadius - 0.008) * sc,
      ringCenter: toOut([0, 0, -Math.min(0.07, o.cuff - 0.03) - 0.01]),
      ringRadius: (Math.min(0.05, o.cuffRadius - 0.022) + 0.006) * sc,
      forward: fwd,
      up,
      lod: o.lod,
      cheap,
      dense: dg ? dg.level.name : live ? 'live' : null,
    },
    poses: POSES,
    /*                                                                                    */
    pose(inp, out) {
      const st = resolve(inp),
        r = skin(st);
      const P = out?.positions || outP,
        N = out?.normals || outN;
      xf(cP, P, n);
      xf(cN, N, n, true);
      return {
        positions: P,
        normals: N,
        joints: jointsOf(r.chains, r.H, r.S),
        grip: st.contact ? { ...gripInfo(st.contact, r.H0), weight: st.cw } : null,
        pose: st.name,
      };
    },
    /*                                     */
    solve(inp) {
      const st = resolve(inp),
        { H } = roots(st.w, st.arm),
        G = st.give ? giveAt(st.give, st.gw) : null;
      return {
        joints: jointsOf(
          ALL.map((_, k) => chain(k, st.c)),
          G ? mm(H, G.R) : H,
          add(G ? ap(H, G.t) : [0, 0, 0], st.shift ? ap(H, st.shift) : [0, 0, 0]),
        ),
        grip: st.contact ? { ...gripInfo(st.contact, H), weight: st.cw } : null,
        controls: st.c,
        wrist: st.w,
      };
    },
    /*                                                                                         */
    grip(name = 'rail', wrist) {
      const G = gripOf(canon(name));
      return gripInfo(G, roots(resolve({ pose: G.name, wrist }).w).H);
    },
    /*
     */
    place(name, target, wrist) {
      const G = glove.grip(name, wrist);
      let T = target;
      if (!(target.length === 16)) {
        const a = norm(target.axis || (target.up && perp(norm(target.up), [1, 0, 0])));
        const u = perp(a, target.up || [0, 1, 0]);
        const X = left ? mul(a, -1) : a; //
        T = m4([X, u, cross(X, u)], target.point || target.origin);
      }
      return mul4(T, G.inverse);
    },
    /*                                                                             */
    fit(name, spec = {}) {
      const { base = GRIPS[name] ? name : 'rail', size, round, length, kind, ...rest } = spec;
      //
      const own0 = worn && o.grips?.[base]?.worn ? o.grips[base] : null,
        own = own0 && (base === 'push' || base === 'cushion' || rest.at || rest.fixed) ? own0 : null;
      const shape = { ...(GRIPS[base]?.shape || {}), ...(own?.shape || {}), ...(rest.shape || {}) };
      if (size) {
        shape.size = typeof size === 'number' ? [size / sc, size / sc] : size.map((v) => v / sc);
        delete shape.round;
        if (round != null) shape.kind = 'bar';
      }
      if (round != null) shape.round = round / sc;
      if (length) shape.length = length / sc;
      if (kind) shape.kind = kind;
      o.grips = {
        ...(o.grips || {}),
        [name]: { ...GRIPS[base], ...(own || {}), ...(size ? { held: undefined } : {}), ...rest, shape, base },
      };
      grips[name] = { ...solveGrip(base, o.grips[name], under), name };
      return glove.grip(name);
    },
    /*                                                                              */
    seat(name = 'rail', over = {}) {
      const b = canon(name),
        def = { ...(GRIPS[b] || o.grips?.[b] || GRIPS.rail) };
      const asked = over.tilt;
      if (over.tilt != null && over.roll == null && def.ease) over = { ...over, tilt: easeTilt(b, over.tilt) };
      const F = seatFrame(def, over, under);
      return {
        ...gripInfo(
          { name: b, F, shape: { kind: def.shape.kind }, spec: def.shape },
          roots(resolve({ wrist: over.wrist || def.wrist }).w).H,
        ),
        tilt: asked ?? def.tilt,
        roll: over.roll ?? def.roll,
        pitch: over.pitch ?? def.pitch ?? 0,
      };
    },
    /*                                                                                        */
    fitSeat(hold) {
      return fitSeat(glove, hold);
    },
    /*                                            */
    bake(inp, name) {
      const r = glove.pose(inp),
        { dense, ...plain } = model;
      return {
        ...plain,
        name: name || model.name + '-' + (r.pose || 'posed'),
        mesh: { ...model.mesh, positions: r.positions.slice(), normals: r.normals.slice() },
        bounds: undefined,
      };
    },
    /*                                                                                       */
    deformer(fn) {
      const all = o.anchor === 'hand',
        cnt = all ? n : G.nSoft;
      const ring = [0, 1, 2].map(() => ({
        key: null,
        P: new Float32Array(cnt * 3),
        N: new Float32Array(cnt * 3),
        res: null,
      }));
      ring.forEach((r) => (r.res = { normals: r.N }));
      let at = 0;
      const step = o.rate ? 1 / o.rate : 0,
        tP = order ? new Float32Array(cnt * 3) : null,
        tN = order ? new Float32Array(cnt * 3) : null;
      const f = (t, out) => {
        const key = step && !glove.layer ? Math.round(t / step) * step : t;
        let r = globalThis.__l1g?.fresh ? null : ring.find((q) => q.key === key);
        const noN = !!globalThis.__noN;
        if (r && r.noN && !noN) {
          r.key = null;
          r = null;
        }
        if (r && globalThis.__l1g) globalThis.__l1g.from = r.from;
        if (!r) {
          r = ring[at];
          at = (at + 1) % 3;
          r.key = key;
          r.noN = noN;
          let inp = fn(key);
          if (glove.adjust) {
            try {
              inp = glove.adjust(key, inp) || inp;
            } catch (e) {
              console.warn('[hands]', e?.message || e);
              glove.adjust = null;
            }
          }
          const st = resolve(inp);
          if (glove.layer) {
            try {
              glove.layer(key, st, inp);
            } catch (e) {
              console.warn('[hands] contact layer:', e?.stack || e);
              glove.layer = null;
              st.fit = null;
            }
          }
          if (globalThis.__l1g) globalThis.__l1g.from = globalThis.__l1g.now;
          skin(st, noN);
          r.from = globalThis.__l1g?.from;
          if (noN) {
            if (order) {
              xf(cP, tP, cnt);
              for (let i = 0; i < cnt; i++) {
                const s = order[i] * 3,
                  d = i * 3;
                r.P[d] = tP[s];
                r.P[d + 1] = tP[s + 1];
                r.P[d + 2] = tP[s + 2];
              }
            } else xf(cP, r.P, cnt);
          } else if (order) {
            xf(cP, tP, cnt);
            xf(cN, tN, cnt, true);
            for (let i = 0; i < cnt; i++) {
              const s = order[i] * 3,
                d = i * 3;
              r.P[d] = tP[s];
              r.P[d + 1] = tP[s + 1];
              r.P[d + 2] = tP[s + 2];
              r.N[d] = tN[s];
              r.N[d + 1] = tN[s + 1];
              r.N[d + 2] = tN[s + 2];
            }
          } else {
            xf(cP, r.P, cnt);
            xf(cN, r.N, cnt, true);
          }
        }
        out.set(r.P.length === out.length ? r.P : r.P.subarray(0, out.length));
        return r.res;
      };
      //
      if (!dg && all && cnt === g.n)
        Object.defineProperty(f, 'l1glove', {
          value: (ts, rp) => {
            const grips = [],
              gi = new Map(),
              fits = [],
              fi2 = new Map(),
              states = [];
            for (const t of ts) {
              const key = step && !glove.layer ? Math.round(t / step) * step : t;
              let inp = fn(key);
              if (glove.adjust) inp = glove.adjust(key, inp) || inp;
              const st = resolve(inp);
              if (glove.layer) glove.layer(key, st, inp);
              let k = -1;
              if (!cheap && st.contact && st.cw > 0.02 && !st.fit?.raw) {
                const C = st.contact;
                k = gi.get(C);
                if (k === undefined) {
                  if (!C.shape?.l1spec) return null;
                  gi.set(C, (k = grips.length));
                  grips.push({ F: { R: C.F.R, o: C.F.o }, spec: C.shape.l1spec, sink: C.def?.sink || 0 });
                }
              }
              let fit = null;
              if (st.fit) {
                const F = st.fit;
                if (F.post || (F.pre && !F.l1)) return null;
                let q = -1;
                if (F.pre && F.raw) {
                  q = fi2.get(F.l1);
                  if (q === undefined) {
                    fi2.set(F.l1, (q = fits.length));
                    fits.push(F.l1);
                  }
                }
                fit = { t: F.t, R: F.R, raw: F.raw, f: q, s: q < 0 ? -1 : F.s };
              }
              states.push({
                c: st.c,
                w: { flex: st.w.flex, dev: st.w.dev },
                k,
                cw: st.cw,
                turn: st.turn,
                give: st.give || null,
                gw: st.gw,
                shift: st.shift || null,
                fit,
                r: roots(st.w, st.arm),
              });
            }
            const map = Int32Array.from(rp, (i) => (order ? order[i / 3] * 3 : i));
            return {
              g: {
                n: g.n,
                P: g.P,
                N: g.N,
                bi: g.bi,
                bw: g.bw,
                fd: g.fd,
                hasF: g.hasF,
                bend: g.bend,
                nSoft: g.nSoft,
                nHand: g.nHand,
                weld: g.weld,
              },
              inv,
              cheap,
              all,
              grips,
              fits,
              states,
              map,
              X: [...C2O[0], ...C2O[1], ...C2O[2], off[0], off[1], off[2]],
            };
          },
        });
      Object.defineProperty(f, 'input', {
        value: (t) => {
          let inp = fn(t);
          return glove.adjust ? glove.adjust(t, inp) || inp : inp;
        },
      });
      if (worn) {
        f.glove = glove;
        f.flush = () => ring.forEach((r) => (r.key = null));
        glove.flush = f.flush;
      }
      return all ? f : { fn: f, parts: ['glove*'] };
    },
    /*                                                                                      */
    mount(S, id, where, drive = {}, extra = {}) {
      const place = typeof where === 'function' ? where : () => where;
      if (typeof drive !== 'function') return S.move(id, glove.bake(drive), place, extra);
      return S.move(id, model, place, { ...extra, deform: glove.deformer(drive) });
    },
    /*                                                                            */
    measure(inp) {
      const raw = inp?.raw;
      const st = resolve(inp),
        keep = st.contact;
      st.key = null;
      if (raw) st.contact = null;
      const r = skin(st);
      st.contact = keep;
      if (!st.contact) return null;
      const F = {
        o: add(r.S, ap(r.H, st.contact.F.o)),
        R: mm(r.H, st.turn ? mm(st.contact.F.R, rx(st.turn * D2R)) : st.contact.F.R),
      };
      let min = 1,
        touching = 0;
      const per = [1, 1, 1, 1, 1, 1];
      for (let i = 0; i < G.nSoft; i++) {
        if (i >= G.nHand && (dg || st.contact.shape.kind === 'plane' || inp.hand)) break;
        const q = toObj(F, [cP[i * 3], cP[i * 3 + 1], cP[i * 3 + 2]]),
          d = st.contact.shape.sdf(q[0], q[1], q[2]);
        const b = g.bi[(dg ? dg.bi[i * 3] : i) * 4],
          k = b >= B_DIG && b < B_WR ? Math.floor((b - B_DIG) / NS) : 5;
        if (d < per[k]) per[k] = d;
        if (d < min) min = d;
        if (d < 0.001) touching++;
      }
      return {
        min: min * sc,
        touching,
        gap: Object.fromEntries([...DIGITS, 'palm'].map((d, k) => [d, +(per[k] * sc * 1000).toFixed(2)])),
      };
    },
  };
  //
  Object.defineProperty(glove, 'inner', {
    value: {
      def: (n) => {
        n = canon(n);
        return GRIPS[n] || o.grips?.[n] ? gripOf(n) : null;
      },
      //
      seatOf(n) {
        n = canon(n);
        if (grips[n]) return grips[n];
        const def = o.grips?.[n] || GRIPS[n];
        if (!def) return null;
        const base = GRIPS[n] ? n : def.base || 'rail';
        if (!def.give?.place || def.fixed || def.frame) return gripOf(n);
        const F = seatFrame(GRIPS[base], def, under);
        return { name: n, def: { ...GRIPS[base], ...def }, F, out: F, shape: { kind: def.shape.kind || 'bar' } };
      },
      rolled(n, r) {
        n = canon(n);
        const k = `${n}~${r}`;
        if (!grips[k]) {
          const G = glove.inner.seatOf(n),
            base = G.def.base || n;
          o.grips = { ...(o.grips || {}), [k]: rolledGrip(base, G, r) };
          grips[k] = { ...solveGrip(base, o.grips[k], under), name: k };
        }
        return k;
      },
      set(n, def) {
        o.grips = { ...(o.grips || {}), [n]: def };
        delete grips[n];
      },
      //
      seated(base, tilt, pitch = 0) {
        const B = GRIPS[base];
        if (!B || base === 'tool' || base === 'push' || base === 'cushion' || o.grips?.[base]) return base;
        tilt = easeTilt(base, tilt ?? B.tilt);
        if (tilt === B.tilt && !pitch) return base;
        const k = `${base}_${tilt}_${pitch}`;
        if (!o.grips?.[k]) o.grips = { ...(o.grips || {}), [k]: { ...B, base, tilt, pitch } };
        return k;
      },
      flush: () => glove.flush?.(),
      g,
      sk,
      C2O,
      cheap,
      live,
      resolve,
      giveAt,
      settle,
      skin: (st) => sk.skin(st, roots(st.w, st.arm), o.anchor === 'hand'),
      dense: (i) => (live ? denseFor(g, o, i, false) : null),
      denseRest: (i) => denseRest(denseFor(g, o, i, false), g, inv, true),
    },
  });
  glove.grips = Object.fromEntries(Object.keys(GRIPS).map((k) => [k, null]));
  for (const k of Object.keys(GRIPS))
    Object.defineProperty(glove.grips, k, { enumerable: true, get: () => glove.grip(k) });
  glove.pose({});
  return glove;
}

bindMaker(makeGlove, canon);

/*                                                                                                  */
export function grasp(t, { touch, release = Infinity, close = 0.5, open = 0.4, hold = 'rail', lead = 0.35 }) {
  const pre = sstep(touch - lead - 0.3, touch - lead * 0.3, t) * (1 - sstep(release + open, release + open + 0.6, t));
  const g = sstep(touch - close * 0.3, touch + close * 0.7, t) * (1 - sstep(release, release + open, t));
  return { curl: lerp(0.35, 0.08, pre), grip: g, hold };
}

/*                                                                     */
export function propMesh(G, o = {}) {
  const P = [],
    I = [];
  if (G.kind === 'plane') {
    const s = o.size || 0.12,
      th = 0.01;
    const c = [
      [-s, 0, -s],
      [s, 0, -s],
      [s, 0, s],
      [-s, 0, s],
      [-s, -th, -s],
      [s, -th, -s],
      [s, -th, s],
      [-s, -th, s],
    ];
    const F = [
      [0, 3, 2, 1],
      [4, 5, 6, 7],
      [0, 1, 5, 4],
      [1, 2, 6, 5],
      [2, 3, 7, 6],
      [3, 0, 4, 7],
    ];
    for (const f of F) {
      const b = P.length / 3;
      for (const i of f) P.push(...c[i]);
      I.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    return { positions: new Float32Array(P), indices: new Uint32Array(I) };
  }
  const a = G.size[0] / 2,
    b = G.size[1] / 2,
    r = Math.min(G.round ?? Math.min(a, b), a, b),
    L = (o.length || G.length || 0.3) / 2;
  const sec = [];
  if (G.kind === 'oval')
    for (let i = 0; i < 32; i++) {
      const an = (i / 32) * 2 * Math.PI;
      sec.push([a * Math.cos(an), b * Math.sin(an)]);
    }
  else
    for (let q = 0; q < 4; q++)
      for (let i = 0; i <= 6; i++) {
        const an = ((q + i / 6) * Math.PI) / 2,
          cz = (q === 0 || q === 3 ? 1 : -1) * (a - r),
          cy = (q < 2 ? 1 : -1) * (b - r);
        sec.push([cz + r * Math.cos(an), cy + r * Math.sin(an)]);
      }
  const m = sec.length;
  for (const x of [-L, L]) for (const [z, y] of sec) P.push(x, y, z);
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    I.push(i, m + i, m + j, i, m + j, j);
  }
  for (const [x, sg] of [
    [-L, 0],
    [L, 1],
  ]) {
    const c0 = P.length / 3;
    P.push(x, 0, 0);
    for (const [z, y] of sec) P.push(x, y, z);
    for (let i = 0; i < m; i++) {
      const u = c0 + 1 + i,
        v = c0 + 1 + ((i + 1) % m);
      if (sg) I.push(c0, v, u);
      else I.push(c0, u, v);
    }
  }
  return { positions: new Float32Array(P), indices: new Uint32Array(I) };
}

/*                                                                                                 */
export async function build(ctx = {}) {
  installSurface(LOOK);
  const cfg = ctx.cfg?.hands || ctx.cfg || {};
  Object.assign(DEFAULTS, cfg.glove || {}, ctx.outside ? { lod: ctx.lod ? 2 : 1 } : {}, cfg.glove || {});
  if (ctx.outside) DEFAULTS.far = !!ctx.lod;
  NOW.route = ctx.route || null;
  NOW.shot = ctx.shot || ctx.id || null;
  NOW.energy = energyOf(ctx.cfg?.energy, ctx.energy);
  NOW.duration = ctx.duration || ctx.dur || ctx.cfg?.duration || null;
  if (cfg.bind === false) DEFAULTS.bind = false;
  if (ctx.outside) {
    keepLast(ctx);
    await loadFits();
  }
  //
  const top = globalThis.__cfg || {},
    lc = top.lod ?? top.config?.lod ?? ctx.cfg?.lod;
  const lodOff =
    ctx.dense?.on === false ||
    lc === false ||
    lc === 'off' ||
    lc === 0 ||
    lc?.dense === false ||
    lc?.on === false ||
    lc?.off === true ||
    lc?.enabled === false ||
    lc?.teams?.owner === false ||
    top.dense === false ||
    ctx.cfg?.dense === false;
  const hc = { ...(typeof top.hands === 'object' ? top.hands : {}), ...(ctx.cfg?.hands || {}) };
  DEFAULTS.dense =
    top.handsDense ??
    top.outside?.handsDense ??
    ctx.cfg?.handsDense ??
    hc.dense ??
    cfg.glove?.dense ??
    (lodOff ? false : ctx.cfg?.dense);
  for (const k of ['denseGain', 'denseBias', 'denseFar', 'clay']) DEFAULTS[k] = hc[k] ?? cfg.glove?.[k] ?? ctx.cfg?.[k];
  if (cfg.show === false) DEFAULTS.show = false;
  const gc = ctx.cfg?.gear;
  if (cfg.tool) DEFAULTS.tool = cfg.tool;
  else if (gc?.toolOpts) DEFAULTS.tool = gc.toolOpts;
  try {
    const R = ctx.mods?.astro?.rig;
    if (R?.GRIP?.length === 3) {
      ASTRO.grip = TOOL_SEAT.at = Array.from(R.GRIP);
      TOOL_SEAT.matrix = m4(
        [
          [1, 0, 0],
          [0, 0, 1],
          [0, -1, 0],
        ],
        TOOL_SEAT.at,
      );
    }
    if (R?.DIM?.fore) {
      ASTRO.fore = R.DIM.fore;
      ASTRO.upper = R.DIM.upper;
    }
  } catch {}
  const api = {
    SHOTS,
    makeGlove,
    grasp,
    propMesh,
    POSES,
    fitSeat,
    wristFrom,
    wristLoad,
    wearGloves,
    astroHand,
    astroInput,
    astroGrips,
    ASTRO,
    TOOL_SEAT,
    toolGrip,
    bindGloves,
  };
  if (!cfg.demo) return { statics: [], movers: [], ...api };
  const movers = ['L', 'R'].map((s, i) => {
    const g = makeGlove(s, { lod: 0 });
    const at = cfg.at || [0, 0, 0];
    return {
      id: 'glove-' + s,
      model: g.model,
      at: () => m4(ID3(), add(at, [i ? -0.15 : 0.15, 0, 0])),
      deform: g.deformer((t) => ({ grip: 0.5 - 0.5 * Math.cos(t * 2), hold: 'rail' })),
    };
  });
  return { movers, ...api };
}
export default {
  build,
  extend,
  SHOTS,
  makeGlove,
  grasp,
  propMesh,
  POSES,
  fitSeat,
  wristFrom,
  wristLoad,
  wearGloves,
  astroHand,
  astroInput,
  astroGrips,
  ASTRO,
  TOOL_SEAT,
  toolGrip,
  bindGloves,
};
