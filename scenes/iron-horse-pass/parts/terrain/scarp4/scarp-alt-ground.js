//
//
//
import * as V from '../../../world/geo/vast.js';
import { RAVINE } from '../../../world/geo/chasm-land.js';
import { noise, clamp, sat, mix, hash, sstep as ss } from '../range/rutil.js';
import { kept, floorOf, riverAt, bedAt, trench, riverEnd, slabAt } from './mix-drop-fit.js';

const X = V.CROSS,
  P = X.chasm,
  ON = !!(P && P.was),
  F = ON ? P.falls[1] : null;
const N1 = noise(7301),
  N2 = noise(7302),
  N3 = noise(7303);
const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
const smax = (a, b, k) => -smin(-a, -b, k);

//
//
//
export const WEST = [
  [11.5, 27, -101.8, 6],
  [10.5, 30, -102, 8],
  [8, 34.5, -102, 10],
  [4, 38.5, -101.8, 10],
  [-2, 40, -101, 10],
  [-7, 40.5, -100.5, 10],
  [-12, 41, -100, 10],
  [-16, 40, -99.5, 10],
  [-19.5, 43, -99, 10],
  [-21, 50, -99, 10],
  [-18, 57, -100, 10],
  [-14, 62, -102, 10],
  [-14.5, 68, -103.5, 10],
  [-19, 74, -104.5, 10],
  [-21, 82, -105.5, 10],
  [-20, 90, -106, 10],
  [-15, 98, -107.5, 8],
  [-14, 106, -107, 8],
  [-19, 114, -106, 8],
  [-21, 130, -107, 6],
  [-18, 150, -109, 6],
  [-16, 175, -111, 4],
  [-10, 210, -114, 2],
  [-4, 270, -120, 0],
];
export const EAST = [
  [43, 22.5, -101.8, 6],
  [45, 26, -102.5, 6],
  [48.5, 30, -103, 6],
  [53.5, 33.5, -103.5, 6],
  [59.5, 34, -104, 6],
  [65, 33.5, -106.5, 6],
  [70, 33, -109, 6],
  [76, 32, -110.5, 6],
  [82, 33.5, -110.5, 6],
  [88, 34, -110.5, 6],
  [94, 35, -110, 6],
  [99, 40, -109.5, 6],
  [102, 46, -109.5, 6],
  [100, 52, -110.5, 6],
  [95, 57, -111, 6],
  [94, 66, -110.5, 6],
  [91, 77, -110, 6],
  [92, 86, -109, 6],
  [95, 96, -108, 6],
  [91, 106, -108.5, 6],
  [85, 116, -108.5, 6],
  [84, 126, -110, 6],
  [90, 134, -110.5, 6],
  [92, 155, -111.5, 4],
  [94, 200, -116, 2],
  [100, 270, -122, 0],
];
//
const BODIES = [
  [-13, 110, 6, 4, 70, -122, 0.4],
  [84, 131, 6, 4, 110, -122, -0.4],
];

//
//
//
//
export const SHELLS = [
  //
  {
    path: [
      [-18.5, 42, -99.5],
      [-12, 41.5, -100],
      [-7, 41, -100.5],
      [-2, 40.5, -101],
      [4, 39, -101.8],
      [8, 35, -102],
      [10.5, 30.5, -102],
    ],
    src: ['east', 34, 54],
    lean: 0.14,
    gain: 0.85,
    ribs: [
      [0.3, 6, 3.5, 3],
      [0.68, 3.5, 2.5, 11],
    ],
    ledge: [0.42, 2.2, 0.25],
  },
  //
  {
    path: [
      [-14, 67, -103],
      [-14, 62, -102],
      [-18, 57, -100],
      [-20.5, 50, -99],
      [-19, 43, -99],
    ],
    src: ['west', 1, 47],
    lean: 0.16,
    gain: 0.85,
    ribs: [[0.3, 5.5, 3, 4]],
    ledge: [0.5, 1.8, -0.3],
  },
  {
    path: [
      [-20, 90, -106],
      [-21, 82, -105.5],
      [-19, 74, -104.5],
      [-14.5, 68, -103.5],
    ],
    src: ['east', 3, 52],
    lean: 0.18,
    gain: 0.85,
    ribs: [[0.6, 5, 2.5, 3]],
    ledge: [0.5, 1.5, 0.2],
  },
  //
  {
    path: [
      [45.5, 26.5, -102.5],
      [49, 30.5, -103],
      [54, 34, -103.5],
      [60, 34.5, -104],
      [66, 34, -107],
      [72, 33, -109.5],
      [80, 33.5, -110.5],
    ],
    src: ['east', 28, 50],
    lean: 0.14,
    gain: 0.85,
    ribs: [
      [0.3, 6, 3, 4],
      [0.7, 4, 2.5, 8],
    ],
    ledge: [0.45, 2.2, -0.2],
  },
  {
    path: [
      [74, 33, -110],
      [83, 34, -110.5],
      [89, 34.5, -110.5],
      [94, 35.5, -110],
      [99, 40.5, -109.5],
      [101.5, 46, -109.5],
      [100.5, 51, -110],
    ],
    src: ['east', 30, 56],
    lean: 0.16,
    gain: 0.85,
    ribs: [[0.4, 6, 3.5, 3]],
    ledge: [0.5, 2, 0.2],
  },
  //
  {
    path: [
      [93.5, 70, -110.5],
      [91.5, 78, -110],
      [92, 86, -109],
      [95, 96, -108],
      [91, 106, -108.5],
      [85.5, 115, -108.5],
    ],
    src: ['east', 14, 48],
    lean: 0.18,
    gain: 0.85,
    ribs: [[0.4, 5, 3, 3]],
    ledge: [0.5, 1.8, 0.2],
  },
];
//
export const PILES = [
  [-12, 47, 6, 12],
  [-11, 72, 5, 10],
  [84, 98, 5, 10],
];
export const deepOn = ON,
  FLOORY = ON ? F.y1 : 0;

const SEG = [];
for (const S of SHELLS)
  for (let i = 0; i + 1 < S.path.length; i++) SEG.push([S.path[i], S.path[i + 1], i === 0, i + 2 === S.path.length]);
/*                                               */
function shelled(x, z) {
  if (z > 125 || x > 112) return 0;
  let k = 0;
  for (const [a, b, first, last] of SEG) {
    const ex = b[0] - a[0],
      ez = b[1] - a[1],
      l = Math.hypot(ex, ez),
      u = ((x - a[0]) * ex + (z - a[1]) * ez) / l;
    const o = ((z - a[1]) * ex - (x - a[0]) * ez) / l;
    if (o < -6 || o > 24) continue;
    const over = Math.max(first ? -u : -u - 6, last ? u - l : u - l - 6);
    k = Math.max(k, 1 - ss(-3, 1, over));
    if (k >= 1) break;
  }
  return k;
}
/*                                            */
export function pileAt(x, z) {
  let h = 0;
  for (const [px, pz, ph, pr] of PILES) {
    const d = Math.hypot(x - px, (z - pz) * 1.1);
    if (d < pr) h = Math.max(h, ph * (1 - d / pr));
  }
  return h;
}

function lipZ(d) {
  let z = F.z0;
  for (let i = 0; i < 5; i++) z += F.z0 - X.warp(z, d);
  return z;
}

//
let RING = null;
function ring() {
  if (RING) return RING;
  const rx = V.riverX(F.z0),
    mid = [];
  for (let d = -12; d <= 12; d += 4) mid.push([rx + d, lipZ(d) + 1.5, F.y0 + 0.5, 0]);
  const R = [...WEST.slice().reverse(), ...mid, ...EAST];
  let s = 0;
  const S = [0];
  for (let i = 1; i < R.length; i++) S.push((s += Math.hypot(R[i][0] - R[i - 1][0], R[i][1] - R[i - 1][1])));
  return (RING = { R, S, a: WEST.length - 1, b: WEST.length + mid.length });
}
const hit = { d: 0, y: 0, r: 0, s: 0, lip: 0 };
/*                                                                                          */
export function brink(x, z) {
  const { R, S, a, b } = ring();
  let best = 1e9,
    ins = false,
    wy = 0,
    wr = 0,
    ww = 0;
  for (let i = 0; i < R.length; i++) {
    const p = R[i],
      q = R[(i + 1) % R.length],
      ex = q[0] - p[0],
      ez = q[1] - p[1];
    if (p[1] > z !== q[1] > z && x < p[0] + (ex * (z - p[1])) / ez) ins = !ins;
    if (i === R.length - 1) continue;
    const l2 = ex * ex + ez * ez,
      u = sat(((x - p[0]) * ex + (z - p[1]) * ez) / l2),
      dx = x - p[0] - ex * u,
      dz = z - p[1] - ez * u,
      d2 = dx * dx + dz * dz;
    if (d2 < best) {
      best = d2;
      hit.s = S[i] + u * (S[i + 1] - S[i]);
      hit.lip = i >= a && i < b ? 1 : 0;
    }
    const w = 1 / ((d2 + 16) * (d2 + 16));
    wy += w * mix(p[2], q[2], u);
    wr += w * mix(p[3], q[3], u);
    ww += w;
  }
  hit.d = (ins ? 1 : -1) * Math.sqrt(best);
  hit.y = wy / ww;
  hit.r = wr / ww;
  return hit;
}

//
function jog(x, z, size, seed) {
  const a = (x * 0.86 - z * 0.52) / size,
    b = (x * 0.78 + z * 0.63) / (size * 1.4);
  const wa = a + 0.4 * Math.sin(a * 1.3 + seed),
    ia = Math.floor(wa),
    wb = b + hash(ia, seed, 1) * 5;
  return hash(ia, Math.floor(wb), seed) * 2 - 1;
}

//
function drop(s, along, n) {
  if (s <= 0) return 0;
  const c1 = 9 + 7 * sat(0.5 + N1.n2(along / 17, 3.1)),
    k = 5.5,
    r1 = c1 / k;
  if (s < r1) return s * k;
  const t = 4.5 * sat(0.3 + 1.4 * N2.n2(along / 13, 7.7)) + 0.5 * n;
  if (s < r1 + t) return c1 + (s - r1) * 0.35;
  const q = s - r1 - Math.max(0, t),
    c2 = c1 + Math.max(0, t) * 0.35;
  return c2 + q * 4.5;
}

const BD = BODIES.map(([x, z, a, b, az, y, tilt], i) => {
  const r = (az * Math.PI) / 180,
    h = (q) => hash(i, q, 31) - 0.5;
  const faces = [
    [0.2 * h(1), b],
    [0.7 + 0.4 * h(2), b * 0.8 + a * 0.45],
    [-0.7 - 0.4 * h(3), b * 0.8 + a * 0.4],
    [1.6 + 0.3 * h(4), a],
    [-1.6 - 0.3 * h(5), a],
    [3.14, b * 2.5],
  ].map(([t, o]) => [Math.cos(r + t), Math.sin(r + t), o]);
  return { x, z, y, tilt, faces, fx: Math.cos(r), fz: Math.sin(r) };
});
function bodyAt(B, x, z, j) {
  const dx = x - B.x,
    dz = z - B.z;
  if (dx * dx + dz * dz > 900) return -1e9;
  let o = -1e9;
  for (const f of B.faces) o = Math.max(o, dx * f[0] + dz * f[1] - f[2]);
  o += j;
  const al = dx * B.fx + dz * B.fz,
    ac = -dx * B.fz + dz * B.fx;
  const top = B.y - 0.45 * al + B.tilt * ac;
  return o <= 0 ? top - 1.2 * ss(-2, 0, o) : top - 1.2 - o * 5;
}

const TAIL = ON ? RAVINE.slice(Math.max(0, RAVINE.length - P.ravine.length - 1)) : [];
export const tailAt = (x, z) => tail(x, z);
const rv = { d: 0, y: 0, w: 0, t: 0 };
function tail(x, z) {
  let best = 1e9;
  for (let i = 0; i < TAIL.length - 1; i++) {
    const a = TAIL[i],
      b = TAIL[i + 1],
      ex = b[0] - a[0],
      ez = b[2] - a[2],
      u = sat(((x - a[0]) * ex + (z - a[2]) * ez) / (ex * ex + ez * ez));
    const dx = x - a[0] - ex * u,
      dz = z - a[2] - ez * u,
      d2 = dx * dx + dz * dz;
    if (d2 < best) {
      best = d2;
      rv.y = mix(a[1], b[1], u);
      rv.w = mix(a[3], b[3], u);
      rv.t = i + u;
    }
  }
  rv.d = Math.sqrt(best);
  return rv;
}

const BOX = [-70, 160, 4, 262];
const stash = new Map();

export function shape(G) {
  if (!ON) return;
  const { H, n, cell, half, gi } = G;
  const ix = (v) => clamp(Math.floor((v + half) / cell), 0, n - 1);
  const i0 = ix(BOX[0]),
    i1 = ix(BOX[1]),
    j0 = ix(BOX[2]),
    j1 = ix(BOX[3]),
    w = i1 - i0 + 1,
    h = j1 - j0 + 1;
  const M = new Float32Array(w * h * 3);
  const H1 = H.slice();
  G.each(BOX[0], BOX[1], BOX[2], BOX[3], (k, x, z) => {
    const c = (((k / n) | 0) - j0) * w + (k % n) - i0,
      h0 = H1[k];
    const rv0 = riverAt(x, z),
      e = rv0.e,
      zw = rv0.zw,
      wy = rv0.wy;
    const B = brink(x, z),
      s0 = B.d,
      crest0 = B.y,
      reach = B.r,
      along = B.s,
      onLip = B.lip;
    const nearTail = x > 45 && z > 0 && z < 200;
    const fo = x > 50 ? floorOf(x, z) : null,
      fw = fo ? fo.w : 0,
      fy = fo ? fo.y : 1e9;
    //
    const g0 = fw > 0 ? mix(h0, Math.min(h0, fy), ss(0.2, 0.8, fw)) : h0;
    let y = h0,
      wt = 0,
      scree = 0;
    const n2 = N2.n2(x / 14, z / 14);
    if (s0 >= -reach - 30 || nearTail || e < 14) {
      const n1 = N1.n2(x / 40, z / 40),
        n3 = N3.n2(x / 5, z / 5);
      const j = 1.3 * jog(x + 2 * n2, z + 2 * n2, 9, 3) + 0.6 * jog(x, z, 4, 8);
      //
      const sh = shelled(x, z),
        free = ss(2, 14, e) * (1 - sh);
      const s = s0 + (j + 1.2 * n2) * free * (s0 > -1 ? 0.6 + 0.4 * ss(0, 4, s0) : 0.6);
      const low = V.riverY(Math.max(z, F.z1 + 1));
      //
      const crest = mix(crest0 + 1.2 * n2 * ss(4, 12, e), g0, ss(110, 150, z) * (1 - sh));
      //
      const bench = low + 0.5 + 0.1 * Math.max(0, e) + 0.8 * n2 * ss(2, 8, e) + 0.3 * n3;
      const total = Math.max(4, crest - bench);
      const tal = (2 + 5 * sat(0.5 + N3.n2(along / 15, 1.3))) * ss(3, 10, e) * (1 - 0.5 * sh);
      const footS = total / 5 + 2.5;
      const pile = pileAt(x, z) * ss(-2, 5, e);
      const talus =
        bench +
        Math.max(Math.max(0, tal - Math.max(0, s - footS + 1) * 0.75), pile + 0.8 * n2 * sat(pile / 3)) +
        0.4 * n3;
      const far = ss(170, 240, z);
      if (s > -0.5 || (sh > 0.5 && s > -2)) {
        let wall = crest - mix(drop(s, along, n3), Math.max(0, s + 1.8) * 12, sh);
        for (const b of BD) {
          const v = bodyAt(b, x, z, j * 0.7);
          if (v > wall - 2) wall = smax(wall, Math.min(v, crest - 1), 1.5);
        }
        const fl = Math.max(bench + slabAt(x, z, n3 + 0.5 * j) * ss(1, 6, e), talus);
        scree = ss(0.3, 2.5, talus - bench) * ss(0, 2, fl - wall);
        let cut = smax(wall, fl, 2);
        //
        cut = Math.min(cut, Math.max(g0, fl));
        y = cut;
        wt = 1;
        if (e < 6) y = Math.max(y, wy + 0.4 + 0.1 * Math.max(0, e));
      } else {
        //
        const o = -s;
        const back =
          crest -
          0.25 * Math.min(o, 4) -
          Math.max(0, o - 4) * (0.9 + 0.4 * n1) -
          Math.max(0, o - reach) * 3 +
          1.0 * n2 * ss(0, 4, o);
        if (reach > 0.5 && back > g0 && !onLip && fw < 0.5) {
          y = mix(h0, Math.max(h0, back), ss(-1, 3, e) * ss(0.5, 4, reach));
          wt = ss(0.5, 3, y - h0);
        }
        //
        if (fw > 0 && o < 14 && g0 < h0) y = mix(Math.min(h0, g0 - 0.4), h0, ss(6, 14, o));
        //
        if (kept && e > -1 && zw < F.z0 + 2 && z > 6) {
          const bank =
            F.y0 + 0.4 + 0.25 * Math.min(Math.max(0, e), 8) + 0.5 * n3 * ss(1, 4, e) - Math.max(0, e - 10) * 0.8;
          const kb = ss(8, 16, z);
          if (bank > y && kb > 0) {
            y = mix(y, bank, kb);
            wt = Math.max(wt, kb * ss(0.3, 1.5, y - h0));
            scree = 0.6;
          }
        }
      }
      //
      if (nearTail) {
        const r = tail(x, z);
        if (r.d < 30) {
          const ro = Math.max(0, r.d - r.w * 0.7),
            fl = r.y + 0.06 * r.d,
            rk = ss(2, 3, r.t) * ss(-1, 3, e);
          const cut = fl + Math.max(0, ro + j * ss(0, 3, ro)) * 1.6;
          const chute = fl + Math.min(ro, 3) * 0.4 - Math.max(0, ro - 3) * 1.2;
          const inside = ss(-2, 2, s0);
          //
          const lo = smin(y, cut, 1.5),
            tt = mix(lo, Math.max(lo, Math.min(chute, r.y + 1.2)), inside);
          y = mix(y, tt, rk * (1 - ss(18, 28, r.d)));
          wt = Math.max(wt, rk * inside * (1 - ss(2, 8, ro)));
          if (inside > 0.5 && ro < 2) scree = Math.max(scree, 0.5);
        }
      }
      //
      if (far > 0) {
        y = mix(y, trench(h0, rv0, n2), far);
        wt *= 1 - far;
      }
      //
      if (kept && e < 1.5) {
        const bed = bedAt(rv0),
          kb = ss(F.z0 - 16, F.z0 - 8, zw);
        const inb = zw < F.z0 ? mix(h0, Math.max(bed, Math.min(h0, bed + 1.5 * ss(-4, 0, e))), kb) : bed;
        const kk = 1 - ss(-0.5, 1.5, e);
        y = mix(y, inb, kk * (zw < F.z0 ? kb : 1));
        wt *= 1 - kk;
      }
      //
      const keep = x < 4 || x > 48 ? ss(17, 21, z) : ss(6, 10, z);
      y = mix(h0, y, keep);
      wt *= keep;
    }
    H[k] = y;
    M[c * 3] = Math.max(wt, 0);
    M[c * 3 + 1] = scree;
    M[c * 3 + 2] = e;
  });
  if (kept && half > BOX[3])
    G.each(-150, 400, BOX[3] + cell, riverEnd, (k, x, z) => {
      const r = riverAt(x, z);
      if (r.e > 60) return;
      H[k] = trench(H[k], r, N2.n2(x / 14, z / 14));
    });
  stash.set(gi, { M, i0, j0, w, h });
}

export function cover(G) {
  const S = stash.get(G.gi);
  if (!S || !G.I.vrock) return;
  stash.delete(G.gi);
  const { M, i0, j0, w, h } = S,
    { H, I, n, cell, half } = G,
    st = Math.max(1, Math.round(1.5 / cell));
  for (let j = st; j < h - st; j++)
    for (let i = st; i < w - st; i++) {
      const c = (j * w + i) * 3,
        wt = M[c];
      if (wt <= 0.01) continue;
      const k = (j + j0) * n + i + i0,
        x = -half + (i + i0 + 0.5) * cell,
        z = -half + (j + j0 + 0.5) * cell;
      const sl = Math.hypot(H[k + st] - H[k - st], H[k + st * n] - H[k - st * n]) / (2 * st * cell),
        nz = N2.n2(x / 12, z / 12);
      const sc = sat(M[c + 1]) * (1 - ss(1.0, 1.5, sl));
      const r = Math.max(ss(0.7, 1.3, sl + 0.2 * nz), 0.75 * ss(3, 8, M[c + 2])) * (1 - sc);
      const bed = 1 - ss(1, 5, M[c + 2] + 2 * nz);
      I.vrock[k] = mix(I.vrock[k], r * (1 - bed), wt);
      I.vscree[k] = mix(I.vscree[k], Math.max(sc, (1 - r) * 0.6) * (1 - bed), wt);
      if (I.vgrav) I.vgrav[k] = mix(I.vgrav[k], bed, wt);
      I.vfor[k] = mix(I.vfor[k], 0.25 * ss(120, 180, z) * (1 - r), wt);
      for (const f of ['vmead', 'vledge', 'vlock']) if (I[f]) I[f][k] *= 1 - wt;
      if (I.vw) I.vw[k] = Math.max(I.vw[k], wt);
    }
}

//
const restAt = (site, x, z) => {
  const g = site.at(site.H0, x, z),
    f = floorOf(x, z);
  return f.w > 0.5 && brink(x, z).d < -1 ? Math.min(g, f.y) : g;
};
const inTail = (x, z) => {
  if (x < 45 || z < 30) return false;
  const r = tail(x, z);
  return r.t > 2.5 && r.d < r.w * 0.8;
};

/*                                                                            */
export function trimCrags(C, site) {
  if (!ON || !C || !site?.H0) return C;
  const g = (x, z) => site.at(site.H0, x, z);
  const hangs = (x, y, z, r) =>
    z > 14 && (inTail(x, z) || (brink(x, z).d > -2 - r && y > restAt(site, x, z) + 1.2 + r * 0.8));
  return C.map((c) => {
    const fs = c.fs,
      fans = c.fans.slice();
    for (let f = 0; f < c.nf; f++) {
      const [fx, fz, fc] = c.fo[f],
        o = f * fs * fs * 2;
      for (let j = 0; j < fs; j++)
        for (let i = 0; i < fs; i++) {
          const k = o + j * fs + i,
            x = fx + i * fc,
            z = fz + j * fc;
          if (z > 14 && brink(x, z).d > -1.5) {
            const h = g(x, z);
            if (fans[k] > h + 1.0) {
              fans[k + fs * fs] = 0;
              fans[k] = Math.min(fans[k], h - 0.5);
            }
          }
        }
    }
    const S = [];
    for (let i = 0; i < c.ns; i++) {
      const o = i * 8;
      if (!hangs(c.stones[o], c.stones[o + 1], c.stones[o + 2], c.stones[o + 3]))
        for (let q = 0; q < 8; q++) S.push(c.stones[o + q]);
    }
    return { ...c, fans, stones: Float32Array.from(S), ns: S.length / 8 };
  });
}

/*                                                                                           */
export function trimFloor(f) {
  if (!ON || !f) return f;
  for (let j = 0; j < f.nz; j++)
    for (let i = 0; i < f.nx; i++) {
      const k = j * f.nx + i,
        x = f.x0 + i,
        z = f.z0 + j;
      if (!f.m[k * 2] || z < 14) continue;
      const d = brink(x, z).d;
      if (d > 1.5) f.m[k * 2] = 0;
      else if (d > -1) f.y[k] -= (d + 1) * 1.6;
      if (f.m[k * 2] && x > 90 && z > 30) {
        const r = tail(x, z);
        if (r.t > 2.5 && r.d < r.w)
          f.y[k] = Math.min(f.y[k], mix(Math.min(f.y[k], r.y + 0.06 * r.d), f.y[k], ss(r.w * 0.4, r.w, r.d)));
      }
    }
  const S = [];
  for (let i = 0; i < f.ns; i++) {
    const o = i * 8,
      x = f.stones[o],
      z = f.stones[o + 2];
    if ((z < 14 || brink(x, z).d < -1 - f.stones[o + 3] * 0.5) && !inTail(x, z))
      for (let q = 0; q < 8; q++) S.push(f.stones[o + q]);
  }
  f.stones = Float32Array.from(S);
  f.ns = S.length / 8;
  return f;
}
